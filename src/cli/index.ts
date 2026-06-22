import { Command } from "commander";

import { registerInit } from "./commands/init.js";
import { registerDoctor } from "./commands/doctor.js";
import { registerDevices } from "./commands/devices.js";
import { registerRun } from "./commands/run.js";
import { registerWatch } from "./commands/watch.js";
import { registerMirror } from "./commands/mirror.js";
import { registerInspect } from "./commands/inspect.js";
import { registerLogs } from "./commands/logs.js";
import { registerReport } from "./commands/report.js";
import { registerClean } from "./commands/clean.js";

const VERSION = "0.0.0";

/**
 * Construye el programa commander con todos los comandos registrados.
 * La capa CLI es delgada: parsea flags y delega al core (ver docs/01-arquitectura.md).
 */
export function buildProgram(): Command {
  const program = new Command();

  program
    .name("tapflow")
    .description(
      "Runner observable de pruebas mobile: ve el flujo de tu app en vivo mientras corre la prueba.",
    )
    .version(VERSION, "-v, --version", "muestra la version de tapflow")
    // Convencion global: --config / TAPFLOW_CONFIG (ver docs/04-comandos-cli.md).
    .option("--config <path>", "ruta a un tapflow.config.yaml distinto al del cwd");

  registerInit(program);
  registerDoctor(program);
  registerDevices(program);
  registerRun(program);
  registerWatch(program);
  registerMirror(program);
  registerInspect(program);
  registerLogs(program);
  registerReport(program);
  registerClean(program);

  return program;
}

export async function run(argv: string[]): Promise<void> {
  const program = buildProgram();
  await program.parseAsync(argv);
}
