/**
 * Marcador temporal para comandos aun no implementados (Incremento 0: andamiaje).
 * Imprime la intencion del comando y sale con codigo 0 para no romper `--help`/CI.
 * Cada `registerX` se ira rellenando con la logica real en los siguientes incrementos.
 */
export function notImplemented(command: string): void {
  process.stdout.write(
    `tapflow ${command}: aun no implementado (andamiaje del MVP1).\n` +
      `Ver el plan en docs/08-roadmap-mvp.md.\n`,
  );
}
