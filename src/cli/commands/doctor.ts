import type { Command } from "commander";

import { runDoctor } from "../../core/doctor.js";
import { out, statusIcon } from "../format.js";

export function registerDoctor(program: Command): void {
  program
    .command("doctor")
    .description("valida el entorno (Node, npm, Appium, drivers, ANDROID_HOME, adb, JDK)")
    .option("--platform <name>", "android | ios (ios solo en macOS)", "android")
    .option("--json", "emite el resultado como JSON (para CI)", false)
    .option("--fix", "intenta acciones seguras de remediacion", false)
    .action(async (opts: { platform: string; json: boolean; fix: boolean }) => {
      const platform = opts.platform === "ios" ? "ios" : "android";
      const report = await runDoctor(platform);

      if (opts.json) {
        out(JSON.stringify(report, null, 2));
      } else {
        out(`tapflow doctor  ·  platform: ${platform}\n`);
        for (const check of report.checks) {
          out(`  ${statusIcon(check.status)} ${check.name.padEnd(22)} ${check.detail}`);
        }
        const { ok, warn, fail, skip } = report.summary;
        const parts = [`${ok} ok`, `${warn} warn`, `${fail} fail`];
        if (skip > 0) parts.push(`${skip} skip`);
        out(`\nResumen: ${parts.join(" · ")}`);
        if (!report.passed) {
          out("Sugerencia: corrige los items en rojo y vuelve a correr 'tf doctor'.");
        }
      }

      // Exit code 2 = error de entorno (ver docs/04-comandos-cli.md).
      if (!report.passed) process.exitCode = 2;
    });
}
