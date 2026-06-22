import { dirname, join } from "node:path";

import { remote, type Browser } from "webdriverio";

import { listAdbDevices } from "./android/adb.js";
import { AppiumServer } from "./appium-server.js";
import { ArtifactManager } from "./artifact-manager.js";
import {
  ConfigError,
  defaultProfileId,
  discoverConfigPath,
  loadConfigFrom,
  resolveProfile,
} from "./config/config-loader.js";
import { EventBus } from "./event-bus.js";
import { logger } from "./logger.js";
import { loadSpec, specName } from "./spec/spec-loader.js";
import { HANDLERS, resolveTarget, type StepContext } from "./step-handlers.js";
import { buildAndroidCaps } from "../drivers/android/uiautomator2.js";
import { LogcatCapture } from "../logs/adb-logcat.js";
import { writeJsonReports } from "../reporters/json.js";
import { writeJunitReport } from "../reporters/junit.js";
import { RunRecorder } from "../reporters/run-model.js";
import type { ResolvedSelector } from "../selectors/selector-resolver.js";
import { loadSelectorMap } from "../selectors/selector-map.js";

export interface RunOptions {
  configPath?: string;
  profile?: string;
  specPath: string;
  device?: string;
  app?: string;
  /** off | on-fail | each-step (override de artifacts.screenshots). */
  screenshots?: "off" | "on-fail" | "each-step";
}

export interface RunSummary {
  status: "passed" | "failed" | "error";
  runDir: string;
  totals: { steps: number; passed: number; failed: number };
}

/**
 * Ejecuta un spec contra un dispositivo Android, emitiendo al event bus y
 * materializando la carpeta de corrida (ver docs/01 flujo de ejecucion).
 * Modo headless del MVP1: sin mirror ni dashboard (esos llegan en Inc 3).
 */
export async function runSpec(opts: RunOptions): Promise<RunSummary> {
  const configPath = discoverConfigPath(opts.configPath);
  if (!configPath) {
    throw new ConfigError("no se encontro tapflow.config.yaml (crea uno con 'tf init').");
  }
  const baseDir = dirname(configPath);
  const config = loadConfigFrom(configPath);

  const profileId = opts.profile ?? defaultProfileId(config);
  const profile = resolveProfile(config, profileId);
  if (profile.platform !== "android") {
    throw new ConfigError(
      `el profile "${profileId}" es platform=${profile.platform}; el MVP1 solo ejecuta Android en local (iOS diferido, ver docs/09).`,
    );
  }

  const spec = loadSpec(opts.specPath);
  const selectorMap = loadSelectorMap(join(baseDir, "selectors.yaml"));
  const serial = await resolveSerial(opts.device, profile.udid, config.env);
  const screenshotPolicy = opts.screenshots ?? config.artifacts.screenshots;

  const artifacts = new ArtifactManager(config.artifacts.dir, profileId, spec.name, new Date(), baseDir);
  artifacts.init();

  const bus = new EventBus();
  const recorder = new RunRecorder(bus, spec.name);
  const procEnv = { ...process.env, ...config.env };

  const appium = new AppiumServer(
    {
      host: config.appium.host,
      port: config.appium.port,
      basePath: config.appium.basePath,
      logLevel: config.appium.logLevel,
      logPath: config.artifacts.appiumLog ? artifacts.appiumLogPath : undefined,
      env: procEnv,
    },
    logger,
  );

  const runId = `${new Date().toISOString()}_${Math.round(performance.now())}`;
  bus.emit("run.start", {
    runId,
    specPath: opts.specPath,
    profile: profileId,
    startedAt: new Date().toISOString(),
  });
  if (config.artifacts.appiumLog) bus.emit("artifact.saved", { kind: "appium-log", path: "appium.log" });

  let browser: Browser | undefined;
  let logcat: LogcatCapture | undefined;
  let passed = 0;
  let failed = 0;

  try {
    await appium.start();

    const caps = buildAndroidCaps({
      profile,
      udid: serial,
      ...(opts.app ? { app: opts.app } : {}),
      sessionTimeoutMs: config.timeouts.session,
      cwd: baseDir,
    });

    logger.info(`abriendo sesion WebdriverIO (${serial})`);
    browser = await remote({
      hostname: config.appium.host,
      port: config.appium.port,
      path: config.appium.basePath,
      capabilities: caps,
      logLevel: "error",
    });

    bus.emit("device.ready", {
      serial,
      platform: "android",
      name: profile.avd ?? serial,
    });
    bus.emit("app.launch", {
      appId: (caps["appium:appPackage"] as string) ?? (profile.app ? "app" : "app"),
    });

    if (config.artifacts.deviceLog) {
      logcat = new LogcatCapture(serial, artifacts.deviceLogPath, bus, procEnv);
      await logcat.start();
      bus.emit("artifact.saved", { kind: "device-log", path: "device.log" });
    }

    const ctx: StepContext = {
      browser,
      platform: "android",
      framework: config.project.framework,
      selectorMap,
      defaultTimeout: spec.defaults.timeout ?? config.timeouts.step,
    };

    for (const step of spec.steps) {
      const stepId = String(step.index);
      const selector = safeResolveSelector(ctx, step.target);
      bus.emit("step.start", {
        stepId,
        action: step.action,
        args: { index: step.index, selector },
      });

      const startedAt = performance.now();
      try {
        await runWithRetries(ctx, step, retriesFor(step, spec, config));
        const durationMs = Math.round(performance.now() - startedAt);

        if (screenshotPolicy === "each-step" || step.action === "screenshot") {
          await capture(bus, artifacts, browser, stepId, step.index, label(step));
        }
        bus.emit("step.pass", { stepId, durationMs });
        passed++;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        let screenshotPath: string | undefined;
        if (screenshotPolicy !== "off") {
          screenshotPath = await capture(bus, artifacts, browser, stepId, step.index, label(step), true);
        }
        bus.emit("step.fail", { stepId, error: message, ...(screenshotPath ? { screenshotPath } : {}) });
        failed++;
        break; // detenemos en el primer fallo (flujo lineal)
      }
    }
  } finally {
    await logcat?.stop();
    if (browser) await browser.deleteSession().catch(() => {});
    await appium.stop();
  }

  const status: RunSummary["status"] = failed > 0 ? "failed" : "passed";
  bus.emit("run.end", {
    runId,
    status: status === "failed" ? "failed" : "passed",
    totals: { passed, failed },
    endedAt: new Date().toISOString(),
  });

  const model = recorder.getModel();
  writeJsonReports(artifacts.runDir, model);
  if (config.reporters.junit) writeJunitReport(artifacts.runDir, model);

  return { status, runDir: artifacts.runDir, totals: { steps: passed + failed, passed, failed } };
}

/** Resuelve el serial efectivo: flag/env > profile.udid > unico dispositivo listo. */
async function resolveSerial(
  flag: string | undefined,
  profileUdid: string | undefined,
  env: NodeJS.ProcessEnv,
): Promise<string> {
  const explicit = flag ?? process.env["TAPFLOW_DEVICE"] ?? profileUdid;
  const ready = (await listAdbDevices({ ...process.env, ...env })).filter(
    (d) => d.status === "device",
  );

  if (explicit) {
    if (ready.length > 0 && !ready.some((d) => d.serial === explicit)) {
      throw new ConfigError(`el dispositivo "${explicit}" no esta conectado/listo (adb devices)`);
    }
    return explicit;
  }
  if (ready.length === 0) {
    throw new ConfigError("no hay dispositivos Android listos (conecta uno o arranca un emulador).");
  }
  if (ready.length > 1) {
    throw new ConfigError(
      `hay ${ready.length} dispositivos conectados; especifica uno con --device <serial>.`,
    );
  }
  return ready[0]!.serial;
}

function retriesFor(
  step: { params: Record<string, unknown> },
  spec: { defaults: { retries?: number } },
  config: { retries: number },
): number {
  const stepRetries = step.params["retries"];
  if (typeof stepRetries === "number") return stepRetries;
  return spec.defaults.retries ?? config.retries;
}

async function runWithRetries(
  ctx: StepContext,
  step: Parameters<(typeof HANDLERS)[keyof typeof HANDLERS]>[1],
  retries: number,
): Promise<void> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await HANDLERS[step.action](ctx, step);
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw lastErr;
}

function safeResolveSelector(
  ctx: StepContext,
  target: string | undefined,
): ResolvedSelector | null {
  if (!target) return null;
  try {
    return resolveTarget(ctx, target).selector;
  } catch {
    return null;
  }
}

function label(step: { action: string; target?: string }): string {
  return step.target ? `${step.action}_${step.target}` : step.action;
}

async function capture(
  bus: EventBus,
  artifacts: ArtifactManager,
  browser: Browser,
  stepId: string,
  index: number,
  lbl: string,
  failed = false,
): Promise<string | undefined> {
  try {
    const b64 = await browser.takeScreenshot();
    const rel = artifacts.saveScreenshot(b64, index, lbl, failed);
    bus.emit("screenshot.captured", { stepId, path: rel, takenAt: new Date().toISOString() });
    return rel;
  } catch {
    return undefined;
  }
}
