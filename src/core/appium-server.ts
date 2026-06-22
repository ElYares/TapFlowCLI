import { execa, type ResultPromise } from "execa";

import type { Logger } from "./logger.js";

export interface AppiumOptions {
  host: string;
  port: number;
  basePath: string;
  logLevel: string;
  /** Ruta de appium.log donde volcar stdout/stderr del server. */
  logPath?: string;
  env?: NodeJS.ProcessEnv;
}

/**
 * Gestiona el ciclo de vida del servidor Appium 3 via execa (modo de control
 * total: puerto, base-path, drivers, serial). Alternativa al WDIO appium
 * service; elegido aqui para instrumentar readiness y teardown explicitos
 * (ver docs/01-arquitectura.md, "Lifecycle de Appium").
 */
export class AppiumServer {
  private proc: ResultPromise | undefined;

  constructor(
    private readonly opts: AppiumOptions,
    private readonly logger: Logger,
  ) {}

  get baseUrl(): string {
    const base = this.opts.basePath === "/" ? "" : this.opts.basePath;
    return `http://${this.opts.host}:${this.opts.port}${base}`;
  }

  /** Arranca Appium y espera a que el endpoint /status responda listo. */
  async start(timeoutMs = 30000): Promise<void> {
    if (await this.isReady()) {
      this.logger.info(`Appium ya disponible en ${this.baseUrl}`);
      return;
    }

    const args = [
      "--port",
      String(this.opts.port),
      "--address",
      this.opts.host,
      "--base-path",
      this.opts.basePath,
      "--log-level",
      this.opts.logLevel,
    ];
    if (this.opts.logPath) args.push("--log", this.opts.logPath);

    this.logger.info(`arrancando Appium: appium ${args.join(" ")}`);
    this.proc = execa("appium", args, {
      env: this.opts.env ?? process.env,
      stdout: this.opts.logPath ? "ignore" : "pipe",
      stderr: this.opts.logPath ? "ignore" : "pipe",
      reject: false,
    });

    await this.waitForReady(timeoutMs);
    this.logger.info(`Appium listo en ${this.baseUrl}`);
  }

  /** Consulta /status una vez. true si el server responde value.ready. */
  async isReady(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/status`);
      if (!res.ok) return false;
      const body = (await res.json()) as { value?: { ready?: boolean } };
      return body.value?.ready !== false;
    } catch {
      return false;
    }
  }

  private async waitForReady(timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await this.isReady()) return;
      await delay(400);
    }
    throw new Error(`Appium no respondio listo en ${timeoutMs}ms (${this.baseUrl}/status)`);
  }

  /** Detiene el server si lo arrancamos nosotros. */
  async stop(): Promise<void> {
    if (!this.proc) return;
    this.logger.info("deteniendo Appium");
    this.proc.kill("SIGTERM");
    try {
      await Promise.race([this.proc, delay(5000)]);
    } catch {
      // el proceso ya termino con codigo != 0; lo ignoramos en teardown
    }
    if (this.proc.exitCode === null && !this.proc.killed) this.proc.kill("SIGKILL");
    this.proc = undefined;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
