import { writeFileSync } from "node:fs";
import { join } from "node:path";

import type { RunModel } from "./run-model.js";

const TAPFLOW_VERSION = "0.0.0";

/**
 * Reporter JSON propio: escribe run.json (detalle completo) y summary.json
 * (plano para CI). Siempre activo (ver docs/07 secciones 3 y 4).
 */
export function writeJsonReports(runDir: string, model: RunModel): string[] {
  const runJsonPath = join(runDir, "run.json");
  writeFileSync(runJsonPath, JSON.stringify(model, null, 2), "utf8");

  const summary = {
    schemaVersion: 1,
    tapflowVersion: TAPFLOW_VERSION,
    runId: model.runId,
    status: model.status,
    profile: model.profile,
    spec: model.spec,
    platform: model.platform,
    device: model.device,
    startedAt: model.startedAt,
    endedAt: model.endedAt,
    durationMs: model.durationMs,
    totals: model.totals,
    artifacts: {
      runJson: "run.json",
      junit: "junit.xml",
      appiumLog: model.logs.appium ? "appium.log" : null,
      deviceLog: model.logs.device ? "device.log" : null,
      screenshotsDir: "screenshots/",
    },
  };
  const summaryPath = join(runDir, "summary.json");
  writeFileSync(summaryPath, JSON.stringify(summary, null, 2), "utf8");

  return [runJsonPath, summaryPath];
}
