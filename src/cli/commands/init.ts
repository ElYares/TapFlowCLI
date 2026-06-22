import type { Command } from "commander";

import { type Framework, writeScaffold } from "../../core/scaffold.js";
import { err, out } from "../format.js";

const FRAMEWORKS: Framework[] = ["react-native", "flutter", "native"];

export function registerInit(program: Command): void {
  program
    .command("init")
    .description("crea la estructura inicial del proyecto (config, specs, selectors, reports)")
    .option(
      "--framework <name>",
      "react-native | flutter | native (adapta spec y selectores de ejemplo)",
      "native",
    )
    .option("--force", "sobrescribe archivos existentes", false)
    .action((opts: { framework: string; force: boolean }) => {
      if (!FRAMEWORKS.includes(opts.framework as Framework)) {
        err(`tapflow init: --framework invalido "${opts.framework}".`);
        err(`  esperado uno de: ${FRAMEWORKS.join(" | ")}`);
        process.exitCode = 2;
        return;
      }
      const framework = opts.framework as Framework;

      out(`tapflow init  ·  framework: ${framework}\n`);
      const { created, skipped } = writeScaffold(process.cwd(), framework, opts.force);

      for (const f of created) out(`  created  ${f}`);
      for (const f of skipped) out(`  skipped  ${f} (ya existe; usa --force para sobrescribir)`);

      out("\nListo. Siguientes pasos:");
      out("  1) tf doctor            # valida tu entorno Android/Linux");
      out("  2) tf devices           # confirma que tu dispositivo aparece");
      out("  3) tf run --watch       # corre el ejemplo con dashboard + espejo en vivo");
    });
}
