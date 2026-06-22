import { pino, type Logger } from "pino";

export type { Logger };

/**
 * Nivel de log resuelto desde TAPFLOW_LOG_LEVEL (ver docs/04-comandos-cli.md).
 * Cae a "info" si la variable no esta o es invalida.
 */
function resolveLevel(): string {
  const valid = ["fatal", "error", "warn", "info", "debug", "trace", "silent"];
  const fromEnv = process.env["TAPFLOW_LOG_LEVEL"]?.toLowerCase();
  return fromEnv && valid.includes(fromEnv) ? fromEnv : "info";
}

/**
 * Logger estructurado con pino. En TTY usa pino-pretty para salida legible;
 * en CI/redirección emite JSON. Cada `log.line` del event bus tambien se
 * persiste a traves de este logger (ver docs/01-arquitectura.md).
 */
export function createLogger(name = "tapflow"): Logger {
  const level = resolveLevel();
  const pretty = process.stdout.isTTY;

  return pino({
    name,
    level,
    ...(pretty
      ? {
          transport: {
            target: "pino-pretty",
            options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname" },
          },
        }
      : {}),
  });
}

/** Logger raiz compartido por la CLI. */
export const logger = createLogger();
