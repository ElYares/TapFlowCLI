import type { Command } from "commander";

import { notImplemented } from "../stub.js";

export function registerLogs(program: Command): void {
  program
    .command("logs")
    .description("captura adb logcat a archivo sin correr una prueba")
    .option("--profile <id>", "resuelve el dispositivo desde el profile", "default")
    .option("--device <udid>", "dispositivo del que capturar")
    .option("-f, --follow", "sigue el log en vivo (tail)", false)
    .option("--output <path>", "archivo de salida")
    .option("--filter <expr>", "filtro logcat (ej. *:E o por tag)")
    .action(() => notImplemented("logs"));
}
