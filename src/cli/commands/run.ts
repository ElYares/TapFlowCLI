import { join } from "node:path";

import type { Command } from "commander";

import { runSpec, type RunOptions } from "../../core/runner.js";
import { err, out } from "../format.js";

/** Acumula valores de flags repetibles (--spec, --tag, --report). */
function collect(value: string, previous: string[]): string[] {
  return previous.concat([value]);
}

export function registerRun(program: Command): void {
  program
    .command("run")
    .description("ejecuta los specs contra un dispositivo; opcionalmente abre dashboard y espejo")
    .option("--profile <id>", "profile a usar (device, app, capabilities)")
    .option("--spec <glob>", "specs a ejecutar (repetible)", collect, [])
    .option("--tag <tag>", "filtra specs/steps por tag (repetible)", collect, [])
    .option("--device <udid>", "fuerza el dispositivo (obligatorio si hay varios)")
    .option("--app <path>", "sobrescribe la app a instalar/lanzar")
    .option("--watch", "abre dashboard + espejo en vivo (llega en Inc 3)", false)
    .option("--no-mirror", "desactiva el espejo")
    .option("--dashboard-port <n>", "puerto del dashboard", "4317")
    .option("--screenshots <policy>", "on-fail | each-step | off")
    .option("--report <fmt>", "allure | junit | html | json (repetible)", collect, [])
    .option("--retries <n>", "reintentos por spec fallido", "0")
    .option("--timeout <ms>", "timeout por step", "30000")
    .option("--headless", "sin mirror ni dashboard (modo CI)", false)
    .action(async (opts: RunCliOptions, command: Command) => {
      const configPath = command.parent?.opts<{ config?: string }>().config;

      if (opts.watch && !opts.headless) {
        err("tapflow run: --watch (mirror + dashboard) llega en el Incremento 3.");
        err("  por ahora corre en modo headless; el motor y los reportes ya funcionan.");
      }

      const specPaths = opts.spec.length > 0 ? opts.spec : [join("specs", "example-login.yaml")];

      let anyFailed = false;
      for (const specPath of specPaths) {
        const runOpts: RunOptions = {
          specPath,
          ...(configPath ? { configPath } : {}),
          ...(opts.profile ? { profile: opts.profile } : {}),
          ...(opts.device ? { device: opts.device } : {}),
          ...(opts.app ? { app: opts.app } : {}),
          ...(opts.screenshots ? { screenshots: opts.screenshots } : {}),
        };

        out(`tapflow run  ·  spec: ${specPath}\n`);
        const summary = await runSpec(runOpts);
        printSummary(summary);
        if (summary.status !== "passed") anyFailed = true;
      }

      // Exit code 1 = fallos de prueba (ver docs/04-comandos-cli.md).
      if (anyFailed) process.exitCode = 1;
    });
}

interface RunCliOptions {
  profile?: string;
  spec: string[];
  tag: string[];
  device?: string;
  app?: string;
  watch: boolean;
  mirror: boolean;
  screenshots?: "off" | "on-fail" | "each-step";
  report: string[];
  headless: boolean;
}

function printSummary(summary: { status: string; runDir: string; totals: { passed: number; failed: number } }): void {
  const { passed, failed } = summary.totals;
  out(`\nResultado: ${passed} pass · ${failed} fail`);
  out(`Reportes:  ${summary.runDir}`);
  out(`Estado:    ${summary.status}`);
}
