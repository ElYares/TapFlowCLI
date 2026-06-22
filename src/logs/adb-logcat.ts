import { createWriteStream, type WriteStream } from "node:fs";

import { execa, type ResultPromise } from "execa";

import { resolveAdbPath } from "../core/android/adb.js";
import type { EventBus } from "../core/event-bus.js";

/**
 * Captura `adb logcat` del dispositivo durante la corrida: lo persiste a
 * device.log y multiplexa cada linea como `log.line` al event bus
 * (ver docs/07 seccion 8 y docs/01).
 */
export class LogcatCapture {
  private proc: ResultPromise | undefined;
  private file: WriteStream | undefined;

  constructor(
    private readonly serial: string,
    private readonly outPath: string,
    private readonly bus: EventBus,
    private readonly env: NodeJS.ProcessEnv = process.env,
  ) {}

  /** Limpia el buffer e inicia la captura ligada al serial. */
  async start(): Promise<void> {
    const adb = resolveAdbPath(this.env);
    try {
      await execa(adb, ["-s", this.serial, "logcat", "-c"], { env: this.env });
    } catch {
      // si no se puede limpiar el buffer, seguimos igual
    }

    this.file = createWriteStream(this.outPath, { flags: "w" });
    this.proc = execa(adb, ["-s", this.serial, "logcat", "-v", "time"], {
      env: this.env,
      buffer: false,
      reject: false,
    });

    this.proc.stdout?.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      this.file?.write(text);
      for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (trimmed) {
          this.bus.emit("log.line", {
            source: "device",
            level: levelOf(trimmed),
            message: trimmed,
            ts: new Date().toISOString(),
          });
        }
      }
    });
  }

  async stop(): Promise<void> {
    this.proc?.kill("SIGTERM");
    this.proc = undefined;
    await new Promise<void>((resolve) => {
      if (!this.file) return resolve();
      this.file.end(() => resolve());
    });
    this.file = undefined;
  }
}

/** Heuristica del nivel logcat a partir del marcador de prioridad (E/W/I/D/V). */
function levelOf(line: string): string {
  const m = line.match(/\s([EWIDV])\s/);
  switch (m?.[1]) {
    case "E":
      return "error";
    case "W":
      return "warn";
    case "D":
      return "debug";
    case "V":
      return "trace";
    default:
      return "info";
  }
}
