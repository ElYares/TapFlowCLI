import { writeFileSync } from "node:fs";
import { join } from "node:path";

import type { RunModel } from "./run-model.js";

/** Escapa atributos/texto XML. */
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Reporter JUnit: cada step se mapea a un <testcase>; un step.fail produce
 * <failure>. El spec completo es un <testsuite> (ver docs/07 seccion 5).
 */
export function writeJunitReport(runDir: string, model: RunModel): string {
  const seconds = (model.durationMs ?? 0) / 1000;
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    `<testsuite name="${esc(model.spec)}" tests="${model.totals.steps}" failures="${model.totals.failed}" time="${seconds.toFixed(3)}" timestamp="${esc(model.startedAt)}">`,
  );

  for (const step of model.steps) {
    const caseName = step.selector ? `${step.name} ${step.selector.value}` : step.name;
    const time = (step.durationMs / 1000).toFixed(3);
    if (step.status === "failed") {
      lines.push(`  <testcase name="${esc(caseName)}" classname="${esc(model.spec)}" time="${time}">`);
      const msg = step.error?.message ?? "step failed";
      lines.push(`    <failure message="${esc(msg)}">${esc(msg)}</failure>`);
      lines.push("  </testcase>");
    } else {
      lines.push(
        `  <testcase name="${esc(caseName)}" classname="${esc(model.spec)}" time="${time}" />`,
      );
    }
  }

  lines.push("</testsuite>");
  const path = join(runDir, "junit.xml");
  writeFileSync(path, lines.join("\n") + "\n", "utf8");
  return path;
}
