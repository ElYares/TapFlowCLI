import type { Command } from "commander";

import { notImplemented } from "../stub.js";

export function registerMirror(program: Command): void {
  program
    .command("mirror")
    .description("abre solo el espejo en vivo del dispositivo (scrcpy nativo, web o screenshots)")
    .option("--device <udid>", "dispositivo a espejar (obligatorio si hay varios)")
    .option("--mode <mode>", "native | web | screenshots (auto por defecto)")
    .option("--port <n>", "puerto del server web (modos web/screenshots)", "4318")
    .action(() => notImplemented("mirror"));
}
