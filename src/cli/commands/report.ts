import type { Command } from "commander";

import { notImplemented } from "../stub.js";

export function registerReport(program: Command): void {
  program
    .command("report")
    .description("genera/abre reportes a partir de una carpeta de corrida")
    .option("--run <dir>", "corrida a reportar (ultima por defecto)")
    .option("--format <fmt>", "allure | html | junit | json", "allure")
    .option("--no-open", "no abrir el reporte en el navegador")
    .option("--out <dir>", "destino del reporte generado")
    .action(() => notImplemented("report"));
}
