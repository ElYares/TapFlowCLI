import type { Command } from "commander";

import { notImplemented } from "../stub.js";

export function registerClean(program: Command): void {
  program
    .command("clean")
    .description("limpia y rota las carpetas de corrida en reports/")
    .option("--all", "borra todas las corridas (ignora la retencion configurada)", false)
    .option("--keep <n>", "conserva las n corridas mas recientes")
    .action(() => notImplemented("clean"));
}
