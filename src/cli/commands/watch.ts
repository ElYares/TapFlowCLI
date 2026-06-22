import type { Command } from "commander";

import { notImplemented } from "../stub.js";

export function registerWatch(program: Command): void {
  program
    .command("watch")
    .description("abre solo el dashboard en tiempo real y se adjunta a una corrida")
    .option("--port <n>", "puerto del dashboard", "4317")
    .option("--run <dir>", "carga una corrida historica especifica")
    .option("--no-open", "no abrir el navegador automaticamente")
    .action(() => notImplemented("watch"));
}
