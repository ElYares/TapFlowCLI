import { existsSync } from "node:fs";
import { join } from "node:path";

import { execa } from "execa";

/**
 * Resuelve el binario `adb` a usar. Precedencia: variable ADB > ANDROID_HOME/
 * platform-tools/adb > `adb` del PATH. Mantener UNA sola fuente de adb es el
 * gotcha verificado para que scrcpy y Appium coexistan (ver docs/02).
 */
export function resolveAdbPath(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env["ADB"];
  if (explicit && existsSync(explicit)) return explicit;

  const home = env["ANDROID_HOME"] ?? env["ANDROID_SDK_ROOT"];
  if (home) {
    const candidate = join(home, "platform-tools", "adb");
    if (existsSync(candidate)) return candidate;
  }
  return "adb";
}

export interface AdbDevice {
  serial: string;
  /** Estado crudo reportado por adb: device | unauthorized | offline | ... */
  status: string;
  type: "physical" | "emulator";
  model?: string;
  product?: string;
  transportId?: string;
}

/**
 * Lista los dispositivos conectados parseando `adb devices -l`.
 * No lanza si adb falla: devuelve lista vacia para que `doctor`/`devices`
 * reporten el problema de forma controlada.
 */
export async function listAdbDevices(env: NodeJS.ProcessEnv = process.env): Promise<AdbDevice[]> {
  const adb = resolveAdbPath(env);
  let stdout: string;
  try {
    ({ stdout } = await execa(adb, ["devices", "-l"], { env }));
  } catch {
    return [];
  }

  return stdout
    .split("\n")
    .slice(1) // descarta "List of devices attached"
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map(parseDeviceLine)
    .filter((d): d is AdbDevice => d !== null);
}

/** Parsea una linea de `adb devices -l`: `<serial> <status> key:val key:val ...` */
function parseDeviceLine(line: string): AdbDevice | null {
  const parts = line.split(/\s+/);
  const serial = parts[0];
  const status = parts[1];
  if (!serial || !status) return null;

  const attrs = new Map<string, string>();
  for (const token of parts.slice(2)) {
    const idx = token.indexOf(":");
    if (idx > 0) attrs.set(token.slice(0, idx), token.slice(idx + 1));
  }

  return {
    serial,
    status,
    type: serial.startsWith("emulator-") ? "emulator" : "physical",
    model: attrs.get("model"),
    product: attrs.get("product"),
    transportId: attrs.get("transport_id"),
  };
}

/** Version del binario adb (linea "Version x.y.z"). null si adb no esta disponible. */
export async function adbVersion(env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const adb = resolveAdbPath(env);
  try {
    const { stdout } = await execa(adb, ["version"], { env });
    const match = stdout.match(/Version\s+([\d.]+)/i);
    return match?.[1] ?? stdout.split("\n")[0] ?? null;
  } catch {
    return null;
  }
}
