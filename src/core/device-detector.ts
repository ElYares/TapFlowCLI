import { execa } from "execa";

import { listAdbDevices, resolveAdbPath, type AdbDevice } from "./android/adb.js";

export interface DeviceListing {
  /** Serial (adb) o nombre del AVD si esta sin arrancar. */
  id: string;
  type: "physical" | "emulator";
  /** device | unauthorized | offline. Los AVD sin arrancar reportan "offline". */
  status: string;
  /** Modelo (fisico) o nombre del AVD (emulador). */
  label?: string;
  avd?: string;
}

/**
 * Lista los AVDs definidos (arrancados o no) via `emulator -list-avds`.
 * Devuelve [] si el binario `emulator` no esta disponible.
 */
export async function listAvds(env: NodeJS.ProcessEnv = process.env): Promise<string[]> {
  try {
    const { stdout } = await execa("emulator", ["-list-avds"], { env });
    return stdout
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("INFO"));
  } catch {
    return [];
  }
}

/**
 * Combina dispositivos conectados (adb) con AVDs definidos pero no arrancados.
 * Un AVD corriendo aparece como `emulator-XXXX` en adb; lo emparejamos por
 * `adb -s emulator-XXXX emu avd name` para no duplicarlo en la lista.
 */
export async function detectDevices(
  env: NodeJS.ProcessEnv = process.env,
): Promise<DeviceListing[]> {
  const [connected, avds] = await Promise.all([listAdbDevices(env), listAvds(env)]);

  const runningAvdNames = new Set<string>();
  const listings: DeviceListing[] = [];

  for (const dev of connected) {
    const avdName = dev.type === "emulator" ? await emulatorAvdName(dev.serial, env) : undefined;
    if (avdName) runningAvdNames.add(avdName);
    listings.push({
      id: dev.serial,
      type: dev.type,
      status: dev.status,
      label: dev.type === "emulator" ? (avdName ?? dev.serial) : deviceLabel(dev),
      ...(avdName ? { avd: avdName } : {}),
    });
  }

  // AVDs definidos pero no corriendo.
  for (const avd of avds) {
    if (!runningAvdNames.has(avd)) {
      listings.push({ id: avd, type: "emulator", status: "offline", label: avd, avd });
    }
  }

  return listings;
}

function deviceLabel(dev: AdbDevice): string | undefined {
  if (dev.model) return dev.model.replace(/_/g, " ");
  return dev.product;
}

/** Pregunta al emulador corriendo su nombre de AVD via consola de adb. */
async function emulatorAvdName(
  serial: string,
  env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
  const adb = resolveAdbPath(env);
  try {
    const { stdout } = await execa(adb, ["-s", serial, "emu", "avd", "name"], { env });
    const name = stdout.split("\n")[0]?.trim();
    return name && name !== "OK" ? name : undefined;
  } catch {
    return undefined;
  }
}
