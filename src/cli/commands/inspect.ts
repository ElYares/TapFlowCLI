import type { Command } from "commander";

import { notImplemented } from "../stub.js";

export function registerInspect(program: Command): void {
  program
    .command("inspect")
    .description("abre Appium Inspector o imprime las capabilities resueltas del profile")
    .option("--profile <id>", "profile cuyas capabilities resolver", "default")
    .option("--open", "abre el inspector / sesion interactiva", false)
    .option("--json", "imprime las capabilities como JSON", false)
    .action(() => notImplemented("inspect"));
}
