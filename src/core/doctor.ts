import { existsSync } from "node:fs";

import { execa } from "execa";

import { adbVersion, listAdbDevices, resolveAdbPath } from "./android/adb.js";
import { isAppium3, isSupportedNode, isSupportedNpm } from "./version.js";

export type CheckStatus = "ok" | "warn" | "fail" | "skip";

export interface CheckResult {
  name: string;
  status: CheckStatus;
  detail: string;
}

export interface DoctorReport {
  platform: "android" | "ios";
  checks: CheckResult[];
  summary: { ok: number; warn: number; fail: number; skip: number };
  /** true si no hay ningun check en estado fail. */
  passed: boolean;
}

async function tryExec(cmd: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execa(cmd, args);
    return stdout.trim();
  } catch {
    return null;
  }
}

/**
 * Detecta el JDK. `java -version` escribe la version en STDERR (no stdout) y
 * sale con codigo 0, asi que lo leemos de stderr.
 */
async function javaPresent(): Promise<boolean> {
  try {
    await execa("java", ["-version"]);
    return true;
  } catch {
    return false;
  }
}

/** Como tryExec pero combina stdout+stderr (algunos comandos como `appium driver list` van a stderr). */
async function tryExecCombined(cmd: string, args: string[]): Promise<string | null> {
  try {
    const { stdout, stderr } = await execa(cmd, args, { reject: false });
    return `${stdout}\n${stderr}`.trim();
  } catch {
    return null;
  }
}

/**
 * Ejecuta la checklist de entorno Android (ver docs/02 seccion 7).
 * No lanza: agrega resultados verde/amarillo/rojo. La decision de exit code
 * (2 si hay algun fail) la toma el comando que la invoca.
 */
export async function runDoctor(
  platform: "android" | "ios" = "android",
  env: NodeJS.ProcessEnv = process.env,
): Promise<DoctorReport> {
  const checks: CheckResult[] = [];

  // --- Runtime ---
  const node = process.version;
  checks.push({
    name: "Node.js",
    status: isSupportedNode(node) ? "ok" : "fail",
    detail: isSupportedNode(node)
      ? `${node} (rango ^20.19 || ^22.12 || >=24)`
      : `${node} fuera de rango (se requiere ^20.19.0 || ^22.12.0 || >=24.0.0)`,
  });

  const npm = await tryExec("npm", ["--version"]);
  checks.push({
    name: "npm",
    status: npm && isSupportedNpm(npm) ? "ok" : "fail",
    detail: npm ? `${npm}${isSupportedNpm(npm) ? "" : " (se requiere >= 10)"}` : "no encontrado",
  });

  // iOS: se omite en Linux por diseno (ver docs/02 seccion 9).
  if (platform === "ios" && process.platform !== "darwin") {
    checks.push({
      name: "iOS",
      status: "skip",
      detail: "omitido fuera de macOS; ver docs/09-ci-cd-e-ios.md",
    });
    return finalize(platform, checks);
  }

  // --- Appium ---
  const appium = await tryExec("appium", ["--version"]);
  checks.push({
    name: "Appium",
    status: appium && isAppium3(appium) ? "ok" : "fail",
    detail: appium
      ? `${appium}${isAppium3(appium) ? "" : " (se requiere 3.x)"}`
      : "no encontrado (npm install -g appium)",
  });

  if (appium) {
    const driverList = (await tryExecCombined("appium", ["driver", "list", "--installed"])) ?? "";
    const hasUia2 = /uiautomator2/.test(driverList);
    checks.push({
      name: "driver uiautomator2",
      status: hasUia2 ? "ok" : "fail",
      detail: hasUia2 ? "instalado" : "no instalado (appium driver install uiautomator2)",
    });
  }

  // --- Android toolchain ---
  const javaHome = env["JAVA_HOME"];
  const hasJava = await javaPresent();
  checks.push({
    name: "JAVA_HOME / JDK",
    status: javaHome && hasJava ? "ok" : hasJava ? "warn" : "fail",
    detail: hasJava
      ? javaHome
        ? `${javaHome}`
        : "JDK presente pero JAVA_HOME no seteado"
      : "JDK no encontrado (instala jdk-openjdk)",
  });

  const androidHome = env["ANDROID_HOME"] ?? env["ANDROID_SDK_ROOT"];
  const androidHomeOk = Boolean(androidHome && existsSync(androidHome));
  checks.push({
    name: "ANDROID_HOME",
    status: androidHomeOk ? "ok" : "fail",
    detail: androidHome
      ? `${androidHome}${androidHomeOk ? "" : " (la carpeta no existe)"}`
      : "no seteado (exporta ANDROID_HOME=/opt/android-sdk)",
  });

  const adbVer = await adbVersion(env);
  checks.push({
    name: "adb",
    status: adbVer ? "ok" : "fail",
    detail: adbVer ? `${adbVer}  (binario: ${resolveAdbPath(env)})` : "no encontrado",
  });

  // --- Dispositivos ---
  const devices = await listAdbDevices(env);
  const ready = devices.filter((d) => d.status === "device");
  const unauthorized = devices.filter((d) => d.status === "unauthorized");
  checks.push({
    name: "Dispositivos",
    status: ready.length > 0 ? "ok" : "fail",
    detail:
      ready.length > 0
        ? `${ready.length} listo(s): ${ready.map((d) => d.serial).join(", ")}`
        : unauthorized.length > 0
          ? `${unauthorized.length} unauthorized (acepta el dialogo RSA en el dispositivo)`
          : "0 dispositivos en estado 'device' (conecta uno o arranca un emulador)",
  });

  // --- scrcpy (opcional, no bloqueante) ---
  const scrcpy = await tryExec("scrcpy", ["--version"]);
  checks.push({
    name: "scrcpy (live mirror)",
    status: scrcpy ? "ok" : "warn",
    detail: scrcpy
      ? `${scrcpy.split("\n")[0]}`
      : "no encontrado (el mirror caera a screenshots de Appium)",
  });

  // --- KVM (opcional, solo para emulador) ---
  const kvmOk = existsSync("/dev/kvm");
  checks.push({
    name: "KVM (emulador)",
    status: kvmOk ? "ok" : "warn",
    detail: kvmOk ? "/dev/kvm accesible" : "/dev/kvm no accesible (solo necesario para emulador)",
  });

  return finalize(platform, checks);
}

function finalize(platform: "android" | "ios", checks: CheckResult[]): DoctorReport {
  const summary = { ok: 0, warn: 0, fail: 0, skip: 0 };
  for (const c of checks) summary[c.status]++;
  return { platform, checks, summary, passed: summary.fail === 0 };
}
