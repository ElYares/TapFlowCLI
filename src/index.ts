import { run } from "./cli/index.js";

run(process.argv).catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`tapflow: ${message}\n`);
  // Exit code 2 = error de entorno/config (ver docs/04-comandos-cli.md).
  process.exit(2);
});
