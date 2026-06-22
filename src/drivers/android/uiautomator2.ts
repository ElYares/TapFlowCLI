import { isAbsolute, resolve } from "node:path";

import type { ResolvedProfile } from "../../core/config/schema.js";

/** Capabilities W3C para una sesion Appium. */
export type Capabilities = Record<string, unknown>;

export interface BuildCapsOptions {
  profile: ResolvedProfile;
  /** Serial del dispositivo a fijar (precedencia: flag/env > profile.udid). */
  udid?: string;
  /** Override de la ruta de la app (.apk). */
  app?: string;
  sessionTimeoutMs?: number;
  /** Directorio base para resolver rutas relativas de `app`. */
  cwd?: string;
}

/**
 * Construye las capabilities del driver UiAutomator2 (Android) a partir del
 * profile resuelto. Camino principal del MVP1 (ver docs/02 y docs/01).
 */
export function buildAndroidCaps(opts: BuildCapsOptions): Capabilities {
  const { profile } = opts;
  const cwd = opts.cwd ?? process.cwd();

  const caps: Capabilities = {
    platformName: "Android",
    "appium:automationName": profile.automationName ?? "UiAutomator2",
    "appium:newCommandTimeout": Math.round((opts.sessionTimeoutMs ?? 120000) / 1000),
  };

  const udid = opts.udid ?? profile.udid;
  if (udid) caps["appium:udid"] = udid;

  const appPath = opts.app ?? profile.app;
  if (appPath) {
    caps["appium:app"] = isAbsolute(appPath) ? appPath : resolve(cwd, appPath);
  } else if (profile.appPackage) {
    // Lanzar app ya instalada por paquete/actividad.
    caps["appium:appPackage"] = profile.appPackage;
    if (profile.appActivity) caps["appium:appActivity"] = profile.appActivity;
  }

  if (profile.autoGrantPermissions) caps["appium:autoGrantPermissions"] = true;
  if (profile.avd) caps["appium:avd"] = profile.avd;

  return caps;
}
