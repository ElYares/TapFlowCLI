import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type Framework = "react-native" | "flutter" | "native";

export interface ScaffoldFile {
  relPath: string;
  content: string;
}

export interface ScaffoldResult {
  created: string[];
  skipped: string[];
}

/** Genera los archivos de andamiaje para `tf init` segun el framework elegido. */
export function scaffoldFiles(framework: Framework): ScaffoldFile[] {
  return [
    { relPath: "tapflow.config.yaml", content: configTemplate(framework) },
    { relPath: join("specs", "example-login.yaml"), content: specTemplate() },
    { relPath: "selectors.yaml", content: selectorsTemplate(framework) },
    { relPath: join("reports", ".gitkeep"), content: "" },
  ];
}

/**
 * Escribe los archivos en `targetDir`. Idempotente: respeta los existentes
 * salvo `force`. Devuelve que se creo y que se omitio.
 */
export function writeScaffold(
  targetDir: string,
  framework: Framework,
  force = false,
): ScaffoldResult {
  const result: ScaffoldResult = { created: [], skipped: [] };
  for (const file of scaffoldFiles(framework)) {
    const abs = join(targetDir, file.relPath);
    if (existsSync(abs) && !force) {
      result.skipped.push(file.relPath);
      continue;
    }
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, file.content, "utf8");
    result.created.push(file.relPath);
  }
  return result;
}

function configTemplate(framework: Framework): string {
  return `# tapflow.config.yaml
# Config principal de TapFlow. Validada con zod en 'tf doctor' y 'tf run'.
# Referencia completa: docs/10-config-referencia.md

project:
  name: mi-app-mobile
  framework: ${framework}            # react-native | flutter | native
  defaultProfile: android-emulator

appium:
  host: 127.0.0.1
  port: 4723
  basePath: /
  autoStart: true

observability:
  mirror:
    enabled: true
    mode: scrcpy                     # scrcpy | web | screenshots
  dashboard:
    enabled: true
    port: 4317
    openBrowser: true

profiles:
  android-base:
    platform: android
    automationName: UiAutomator2
    autoGrantPermissions: true
    app: ./builds/app-debug.apk

  android-emulator:
    extends: android-base
    deviceType: emulator
    avd: Pixel_7_API_34

  android-real:
    extends: android-base
    deviceType: real
    # udid: RZ8N12ABCDE              # fija el serial si tienes varios dispositivos

artifacts:
  dir: reports
  screenshots: on-fail               # on-fail | each-step | off

reporters:
  json: true
  junit: true

# Un solo adb para Appium y scrcpy (gotcha verificado, ver docs/02).
env:
  ANDROID_HOME: ${process.env["ANDROID_HOME"] ?? "/opt/android-sdk"}
  ADB: ${process.env["ANDROID_HOME"] ?? "/opt/android-sdk"}/platform-tools/adb
`;
}

function specTemplate(): string {
  return `# specs/example-login.yaml
# Acciones core del MVP1: launchApp, waitForVisible, type, tap, assertText.
name: Login basico
steps:
  - launchApp
  - waitForVisible: { target: login.email }
  - type: { target: login.email, text: "qa@tapflow.dev" }
  - type: { target: login.password, text: "secret" }
  - tap: { target: login.submit }
  - assertText: { target: home.greeting, equals: "Bienvenido" }
`;
}

function selectorsTemplate(framework: Framework): string {
  const header = `# selectors.yaml
# Selectores por plataforma: strategy + value. NUNCA asumir 'accessibility id'
# para ambas plataformas (ver docs/05-specs-y-selectores.md).
`;

  if (framework === "react-native") {
    return `${header}# React Native: testID -> resource-id en Android para View/Text/Button,
# pero NO para TextInput (requiere content-desc u otra estrategia). Ver docs/06.
login.email:
  android: { strategy: id, value: "login.email" }        # OJO: TextInput puede necesitar accessibility id
  ios: { strategy: accessibility id, value: "login.email" }
login.password:
  android: { strategy: id, value: "login.password" }
  ios: { strategy: accessibility id, value: "login.password" }
login.submit:
  android: { strategy: id, value: "login.submit" }
  ios: { strategy: accessibility id, value: "login.submit" }
home.greeting:
  android: { strategy: id, value: "home.greeting" }
  ios: { strategy: accessibility id, value: "home.greeting" }
`;
  }

  if (framework === "flutter") {
    return `${header}# Flutter: Semantics.identifier (Flutter 3.19+) -> resource-id en Android,
# accessibilityIdentifier en iOS. Ver docs/06-testability-kit.md.
login.email:
  android: { strategy: id, value: "login.email" }
  ios: { strategy: accessibility id, value: "login.email" }
login.password:
  android: { strategy: id, value: "login.password" }
  ios: { strategy: accessibility id, value: "login.password" }
login.submit:
  android: { strategy: id, value: "login.submit" }
  ios: { strategy: accessibility id, value: "login.submit" }
home.greeting:
  android: { strategy: id, value: "home.greeting" }
  ios: { strategy: accessibility id, value: "home.greeting" }
`;
  }

  return `${header}# Nativo: resource-id (Android) / accessibility id segun la app.
login.email:
  android: { strategy: id, value: "com.miempresa.app:id/login_email" }
  ios: { strategy: accessibility id, value: "login_email" }
login.password:
  android: { strategy: id, value: "com.miempresa.app:id/login_password" }
  ios: { strategy: accessibility id, value: "login_password" }
login.submit:
  android: { strategy: id, value: "com.miempresa.app:id/login_submit" }
  ios: { strategy: accessibility id, value: "login_submit" }
home.greeting:
  android: { strategy: id, value: "com.miempresa.app:id/home_greeting" }
  ios: { strategy: accessibility id, value: "home_greeting" }
`;
}
