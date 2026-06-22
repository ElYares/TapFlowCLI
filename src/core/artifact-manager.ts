import { mkdirSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";

/**
 * Crea y gestiona la carpeta autocontenida de una corrida (ver docs/07 seccion 2).
 * Nombre: `<fecha>_tapflow_<profile>_<spec>` bajo `artifacts.dir`.
 */
export class ArtifactManager {
  readonly runDir: string;
  readonly screenshotsDir: string;

  constructor(
    artifactsDir: string,
    profile: string,
    spec: string,
    now: Date = new Date(),
    cwd: string = process.cwd(),
  ) {
    const root = isAbsolute(artifactsDir) ? artifactsDir : resolve(cwd, artifactsDir);
    const date = now.toISOString().slice(0, 19).replace(/:/g, "-");
    this.runDir = join(root, `${date}_tapflow_${profile}_${spec}`);
    this.screenshotsDir = join(this.runDir, "screenshots");
  }

  /** Crea la estructura base de la carpeta de corrida. */
  init(): void {
    mkdirSync(this.screenshotsDir, { recursive: true });
  }

  /** Ruta absoluta de appium.log dentro de la corrida. */
  get appiumLogPath(): string {
    return join(this.runDir, "appium.log");
  }

  /** Ruta absoluta de device.log dentro de la corrida. */
  get deviceLogPath(): string {
    return join(this.runDir, "device.log");
  }

  /**
   * Guarda un screenshot (base64 PNG de Appium) con nombre secuencial.
   * Devuelve la ruta RELATIVA a la carpeta de corrida (portabilidad del zip).
   */
  saveScreenshot(base64: string, index: number, label: string, failed: boolean): string {
    const safe = label.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const prefix = String(index).padStart(3, "0");
    const name = `${prefix}_${failed ? "FAIL_" : ""}${safe}.png`;
    const abs = join(this.screenshotsDir, name);
    writeFileSync(abs, Buffer.from(base64, "base64"));
    return relative(this.runDir, abs);
  }
}
