import type { EventBus } from "../core/event-bus.js";
import type { ResolvedSelector } from "../selectors/selector-resolver.js";

export type RunStatus = "passed" | "failed" | "error" | "running";
export type StepStatus = "passed" | "failed" | "running";

export interface StepRecord {
  index: number;
  name: string;
  selector: ResolvedSelector | null;
  status: StepStatus;
  startedAt: string;
  durationMs: number;
  screenshots: string[];
  error: { type: string; message: string } | null;
}

export interface RunModel {
  schemaVersion: 1;
  runId: string;
  status: RunStatus;
  profile: string;
  spec: string;
  platform: string;
  device: { name: string; udid: string } | null;
  app: { appId: string; activity?: string } | null;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  totals: { steps: number; passed: number; failed: number; skipped: number };
  steps: StepRecord[];
  logs: { appium?: string; device?: string };
}

/**
 * Construye el {@link RunModel} a partir del event bus: es el unico punto que
 * traduce eventos a estado de corrida (ver docs/07 seccion 4, mapeo evento ->
 * run.json). Los reporters serializan este modelo en run.end.
 */
export class RunRecorder {
  private model: RunModel = emptyModel();
  private readonly byStep = new Map<string, StepRecord>();

  constructor(bus: EventBus, spec: string) {
    this.model.spec = spec;
    bus.on("run.start", (e) => {
      this.model.runId = e.runId;
      this.model.profile = e.profile;
      this.model.startedAt = e.startedAt;
      this.model.status = "running";
    });
    bus.on("device.ready", (e) => {
      this.model.platform = e.platform;
      this.model.device = { name: e.name, udid: e.serial };
    });
    bus.on("app.launch", (e) => {
      this.model.app = { appId: e.appId, ...(e.activity ? { activity: e.activity } : {}) };
    });
    bus.on("step.start", (e) => {
      const args = (e.args ?? {}) as { index?: number; selector?: ResolvedSelector | null };
      const step: StepRecord = {
        index: args.index ?? this.model.steps.length + 1,
        name: e.action,
        selector: args.selector ?? null,
        status: "running",
        startedAt: new Date().toISOString(),
        durationMs: 0,
        screenshots: [],
        error: null,
      };
      this.byStep.set(e.stepId, step);
      this.model.steps.push(step);
    });
    bus.on("step.pass", (e) => {
      const step = this.byStep.get(e.stepId);
      if (step) {
        step.status = "passed";
        step.durationMs = e.durationMs;
      }
    });
    bus.on("step.fail", (e) => {
      const step = this.byStep.get(e.stepId);
      if (step) {
        step.status = "failed";
        step.error = { type: "Error", message: e.error };
        if (e.screenshotPath) step.screenshots.push(e.screenshotPath);
      }
    });
    bus.on("screenshot.captured", (e) => {
      const step = e.stepId ? this.byStep.get(e.stepId) : undefined;
      if (step && !step.screenshots.includes(e.path)) step.screenshots.push(e.path);
    });
    bus.on("artifact.saved", (e) => {
      if (e.kind === "appium-log") this.model.logs.appium = e.path;
      if (e.kind === "device-log") this.model.logs.device = e.path;
    });
    bus.on("run.end", (e) => {
      this.model.status = e.status;
      this.model.endedAt = e.endedAt;
      this.model.totals = {
        steps: this.model.steps.length,
        passed: e.totals.passed,
        failed: e.totals.failed,
        skipped: 0,
      };
      const start = Date.parse(this.model.startedAt);
      const end = Date.parse(e.endedAt);
      this.model.durationMs = Number.isNaN(start) || Number.isNaN(end) ? null : end - start;
    });
  }

  getModel(): RunModel {
    return this.model;
  }
}

function emptyModel(): RunModel {
  return {
    schemaVersion: 1,
    runId: "",
    status: "running",
    profile: "",
    spec: "",
    platform: "",
    device: null,
    app: null,
    startedAt: "",
    endedAt: null,
    durationMs: null,
    totals: { steps: 0, passed: 0, failed: 0, skipped: 0 },
    steps: [],
    logs: {},
  };
}
