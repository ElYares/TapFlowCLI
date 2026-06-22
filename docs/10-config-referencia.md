# Referencia de configuracion (tapflow.config.yaml)

*Referencia completa del archivo `tapflow.config.yaml`: cada seccion anotada, tablas campo por campo, validacion con zod, herencia de profiles, precedencia de overrides y variables `TAPFLOW_*`, mas ejemplos minimo y completo.*

Navegacion: [Volver al indice](../README.md) | Relacionados: [Entorno Android en Linux](02-entorno-android-linux.md) · [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) · [Reportes y artefactos](07-reportes-y-artefactos.md) · [Comandos CLI](04-comandos-cli.md)

---

## 1. Vision general

`tapflow.config.yaml` es la **fuente unica de configuracion** del proyecto. Lo crea `tf init`, lo leen todos los comandos (`run`, `doctor`, `devices`, `mirror`, `watch`, `inspect`, `report`) y se valida con **zod** antes de cualquier ejecucion. Su diseno sigue cuatro secciones logicas:

| Seccion | Para que sirve | Doc relacionado |
| --- | --- | --- |
| `project` | Identidad del proyecto y defaults globales. | este doc |
| `appium` | Como hablar con el servidor Appium 3. | [Entorno Android en Linux](02-entorno-android-linux.md) |
| `observability` | Espejo en vivo y dashboard (prioridad #1). | [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) |
| `profiles` | Dispositivos + apps + capabilities por target. | [Entorno Android en Linux](02-entorno-android-linux.md) |
| `artifacts` / `reporters` | Que se persiste y en que formatos. | [Reportes y artefactos](07-reportes-y-artefactos.md) |
| `timeouts` / `retries` / `env` | Politicas transversales y entorno de procesos. | este doc |

> Como se busca el archivo: por defecto se busca `tapflow.config.yaml` en el directorio actual y hacia arriba. Se puede apuntar a otro con `--config` o `TAPFLOW_CONFIG` (ver [Comandos CLI](04-comandos-cli.md)).

---

## 2. Archivo completo y anotado

El siguiente bloque es un `tapflow.config.yaml` **completo y comentado**. Casi todo tiene default sensato (ver tablas en la seccion 3); lo unico realmente **obligatorio** es `project.name` y al menos un profile con `platform`.

```yaml
# tapflow.config.yaml
# Config principal de TapFlow. Validada con zod en `tf doctor` y `tf run`.

# ---------------------------------------------------------------------------
# project: identidad y defaults globales del proyecto
# ---------------------------------------------------------------------------
project:
  name: mi-app-mobile                # (obligatorio) nombre del proyecto; aparece en reportes y dashboard
  framework: react-native            # react-native | flutter | native  -> afecta resolucion de selectores
  defaultReport: json                # reporte por defecto si no pasas --report: junit | allure | html | json
  defaultProfile: android-emulator   # profile usado si no pasas --profile

# ---------------------------------------------------------------------------
# appium: conexion al servidor Appium 3 (GA ago-2025)
# ---------------------------------------------------------------------------
appium:
  host: 127.0.0.1                    # host del servidor Appium
  port: 4723                         # puerto Appium estandar
  basePath: /                        # base path del endpoint W3C (Appium 3 usa "/")
  logLevel: info                     # nivel de log de Appium: error|warn|info|debug
  autoStart: true                    # si true, TapFlow arranca Appium con execa; si false, espera uno ya corriendo

# ---------------------------------------------------------------------------
# observability: live mirror + dashboard (prioridad #1 del producto)
# ---------------------------------------------------------------------------
observability:
  mirror:
    enabled: true                    # espejo en vivo del dispositivo
    mode: scrcpy                     # scrcpy (ventana nativa) | web (ws-scrcpy en navegador) | screenshots (fallback)
  dashboard:
    enabled: true                    # panel web en tiempo real (pasos, screenshots, logs)
    port: 4317                       # puerto del servidor del dashboard
    openBrowser: true                # abre el navegador automaticamente al iniciar

# ---------------------------------------------------------------------------
# profiles: targets (dispositivo + app + capabilities)
# Un profile puede extender otro con `extends` (ver seccion 4).
# ---------------------------------------------------------------------------
profiles:
  # --- Base reutilizable (no se corre directo; se hereda) ---
  android-base:
    platform: android                # android | ios
    automationName: UiAutomator2     # driver Appium; Android -> UiAutomator2
    autoGrantPermissions: true       # acepta dialogos de permisos al instalar/lanzar
    app: ./builds/app-debug.apk      # ruta al .apk a instalar/lanzar (o usa appPackage/appActivity)

  # --- Emulador (deriva de android-base) ---
  android-emulator:
    extends: android-base
    deviceType: emulator             # emulator | real  (informativo + seleccion en `tf devices`)
    avd: Pixel_7_API_34              # nombre del AVD a arrancar si no hay emulador corriendo

  # --- Dispositivo fisico (deriva de android-base) ---
  android-real:
    extends: android-base
    deviceType: real
    udid: RZ8N12ABCDE                # serial del dispositivo; se propaga a Appium Y a scrcpy
    # Alternativa a `app`: lanzar app ya instalada por paquete/actividad
    appPackage: com.miempresa.app
    appActivity: com.miempresa.app.MainActivity

  # --- iOS: DISENADO pero DIFERIDO (requiere macOS/Xcode/WebDriverAgent) ---
  # Ver [CI/CD e iOS](09-ci-cd-e-ios.md). No ejecutable en Linux local.
  ios-simulator:
    platform: ios
    automationName: XCUITest         # solo macOS
    deviceType: simulator
    deviceName: "iPhone 15"          # nombre del simulador
    app: ./builds/MiApp.app
  ios-real:
    platform: ios
    automationName: XCUITest         # solo macOS
    deviceType: real
    udid: "00008110-XXXXXXXXXXXX"
    app: ./builds/MiApp.ipa

# ---------------------------------------------------------------------------
# artifacts: que se persiste por corrida (ver carpeta por corrida en docs/07)
# ---------------------------------------------------------------------------
artifacts:
  dir: reports                       # raiz de las carpetas por corrida
  screenshots: on-fail               # on-fail | each-step | off
  video: false                       # graba session.mp4 de la corrida
  appiumLog: true                    # persiste appium.log
  deviceLog: true                    # persiste device.log (adb logcat)
  retention:                         # politica de retencion/limpieza (ver docs/07)
    maxRuns: 20                      # conserva las ultimas N corridas
    maxAgeDays: 14                   # borra corridas mas viejas que N dias
    keepVideosOnPass: false          # si false, descarta el video de las corridas en verde

# ---------------------------------------------------------------------------
# reporters: formatos de reporte emitidos desde el event bus
# ---------------------------------------------------------------------------
reporters:
  json: true                         # run.json + summary.json (formato propio, siempre util)
  junit: true                        # junit.xml (consumo CI)
  allure: false                      # allure-results/ (render con `allure generate/serve`)
  html: false                        # reporte HTML autocontenido

# ---------------------------------------------------------------------------
# timeouts / retries: politicas transversales
# ---------------------------------------------------------------------------
timeouts:
  step: 30000                        # ms por step antes de fallar
  implicit: 0                        # espera implicita de WebdriverIO (ms); 0 = sin espera implicita
  session: 120000                    # newCommandTimeout de Appium (ms): inactividad antes de cerrar sesion
retries: 0                           # reintentos por spec fallido

# ---------------------------------------------------------------------------
# env: variables inyectadas a los procesos externos (Appium, adb, scrcpy)
# CLAVE para que Appium y scrcpy compartan EL MISMO adb (gotcha verificado).
# ---------------------------------------------------------------------------
env:
  ANDROID_HOME: /home/elyares/Android/Sdk
  ADB: /home/elyares/Android/Sdk/platform-tools/adb   # una sola fuente de adb
  JAVA_HOME: /usr/lib/jvm/java-21-openjdk
```

> Nota de coherencia de puertos: los puertos `4317` (dashboard) y `4318` (mirror web) coinciden con los defaults de los flags `--dashboard-port` / `--port` documentados en [Comandos CLI](04-comandos-cli.md) y con los de [Observabilidad](03-observabilidad-mirror-dashboard.md). El valor canonico es **4317/4318** sin conflicto pendiente.

---

## 3. Campos por seccion

Tipo, default y descripcion de cada campo. Donde dice "obligatorio" no hay default y zod fallara si falta.

### 3.1 `project`

| Campo | Tipo | Default | Descripcion |
| --- | --- | --- | --- |
| `name` | string | (obligatorio) | Nombre del proyecto; aparece en reportes y dashboard. |
| `framework` | enum `react-native\|flutter\|native` | `native` | Convencion de selectores. Afecta resolucion por plataforma (ver [Specs y selectores](05-specs-y-selectores.md)). |
| `defaultReport` | enum `junit\|allure\|html\|json` | `json` | Reporte emitido si no se pasa `--report`. |
| `defaultProfile` | string | `default` | Profile usado si no se pasa `--profile`. |

### 3.2 `appium`

| Campo | Tipo | Default | Descripcion |
| --- | --- | --- | --- |
| `host` | string | `127.0.0.1` | Host del servidor Appium. |
| `port` | number | `4723` | Puerto del servidor Appium. |
| `basePath` | string | `/` | Base path del endpoint W3C. Appium 3 usa `/`. |
| `logLevel` | enum `error\|warn\|info\|debug` | `info` | Nivel de log de Appium. |
| `autoStart` | boolean | `true` | Si `true`, TapFlow arranca Appium con execa; si `false`, asume uno ya corriendo en `host:port`. |

### 3.3 `observability.mirror`

| Campo | Tipo | Default | Descripcion |
| --- | --- | --- | --- |
| `enabled` | boolean | `true` | Activa el espejo en vivo. |
| `mode` | enum `scrcpy\|web\|screenshots` | `scrcpy` | `scrcpy`=ventana nativa local; `web`=ws-scrcpy en navegador; `screenshots`=fallback universal por polling de `takeScreenshot`. |

### 3.4 `observability.dashboard`

| Campo | Tipo | Default | Descripcion |
| --- | --- | --- | --- |
| `enabled` | boolean | `true` | Activa el dashboard web en tiempo real. |
| `port` | number | `4317` | Puerto del servidor del dashboard (bind a `localhost`). |
| `openBrowser` | boolean | `true` | Abre el navegador al iniciar. |

### 3.5 `profiles.<id>`

Cada clave bajo `profiles` es un profile. Campos comunes y especificos por plataforma:

| Campo | Tipo | Default | Descripcion |
| --- | --- | --- | --- |
| `extends` | string | — | ID de otro profile del que hereda (ver seccion 4). |
| `platform` | enum `android\|ios` | (obligatorio salvo que lo herede) | Plataforma del target. iOS diferido en local. |
| `automationName` | string | `UiAutomator2` (android) / `XCUITest` (ios) | Driver Appium. |
| `app` | path | — | Ruta al `.apk`/`.app`/`.ipa` a instalar/lanzar. |
| `appPackage` | string | — | (Android) Paquete a lanzar si la app ya esta instalada. |
| `appActivity` | string | — | (Android) Actividad de arranque. |
| `udid` | string | — | Serial/UDID del dispositivo. Se propaga a Appium **y** a scrcpy. Obligatorio si hay varios conectados. |
| `avd` | string | — | (Android emulator) Nombre del AVD a arrancar si no hay emulador corriendo. |
| `deviceType` | enum `real\|emulator\|simulator` | — | Tipo de dispositivo; orienta `tf devices` y la seleccion. |
| `deviceName` | string | — | (iOS) Nombre del simulador. |
| `autoGrantPermissions` | boolean | `false` | (Android) Acepta dialogos de permisos al instalar/lanzar. |

> Recordatorio verificado: para que **scrcpy y Appium/UiAutomator2 coexistan**, ambos deben usar el **mismo adb** (`ADB`/`ANDROID_HOME` en `env`) y, con varios dispositivos, hay que fijar `udid`. Detalle en [Entorno Android en Linux](02-entorno-android-linux.md).

### 3.6 `artifacts`

| Campo | Tipo | Default | Descripcion |
| --- | --- | --- | --- |
| `dir` | path | `reports` | Raiz de las carpetas por corrida. |
| `screenshots` | enum `on-fail\|each-step\|off` | `on-fail` | Politica de captura. |
| `video` | boolean | `false` | Graba `videos/session.mp4`. |
| `appiumLog` | boolean | `true` | Persiste `appium.log`. |
| `deviceLog` | boolean | `true` | Persiste `device.log` (logcat). |
| `retention.maxRuns` | number | `20` | Conserva las ultimas N corridas; borra el exceso. |
| `retention.maxAgeDays` | number | `14` | Borra corridas mas viejas que N dias. |
| `retention.keepVideosOnPass` | boolean | `false` | Si `false`, descarta el video de las corridas en verde. |

Estructura de la carpeta por corrida y esquemas de `run.json`/`summary.json` en [Reportes y artefactos](07-reportes-y-artefactos.md).

### 3.7 `reporters`

| Campo | Tipo | Default | Descripcion |
| --- | --- | --- | --- |
| `json` | boolean | `true` | Emite `run.json` + `summary.json` (formato propio). |
| `junit` | boolean | `true` | Emite `junit.xml`. |
| `allure` | boolean | `false` | Emite `allure-results/`. |
| `html` | boolean | `false` | Emite reporte HTML autocontenido. |

Cada reporter es un **suscriptor del event bus**; activar/desactivar formatos no toca el motor.

### 3.8 `timeouts`, `retries`, `env`

| Campo | Tipo | Default | Descripcion |
| --- | --- | --- | --- |
| `timeouts.step` | number (ms) | `30000` | Timeout por step. |
| `timeouts.implicit` | number (ms) | `0` | Espera implicita de WebdriverIO. |
| `timeouts.session` | number (ms) | `120000` | `newCommandTimeout` de Appium. |
| `retries` | number | `0` | Reintentos por spec fallido. |
| `env` | map<string,string> | `{}` | Variables inyectadas a procesos externos (Appium/adb/scrcpy). Soporta `ANDROID_HOME`, `ADB`, `JAVA_HOME`, etc. |

---

## 4. Herencia y composicion de profiles (`extends`)

Para evitar repetir capabilities entre emulador y dispositivo real, un profile puede **extender** otro con `extends`. La resolucion es un **merge superficial por campo**: el profile hijo sobrescribe solo las claves que define; el resto las hereda del padre. `extends` admite **encadenamiento** (un base, un intermedio y un concreto), resuelto de la raiz hacia abajo. No se permiten ciclos (zod los detecta y falla).

```yaml
profiles:
  # Base: capabilities comunes a todo Android. No se corre directo.
  android-base:
    platform: android
    automationName: UiAutomator2
    autoGrantPermissions: true
    app: ./builds/app-debug.apk

  # Hijo 1: emulador. Hereda todo lo anterior y añade el AVD.
  android-emulator:
    extends: android-base
    deviceType: emulator
    avd: Pixel_7_API_34

  # Hijo 2: dispositivo real. Sobrescribe `app` y fija udid.
  android-real:
    extends: android-base
    deviceType: real
    udid: RZ8N12ABCDE
    app: ./builds/app-release.apk   # override del `app` heredado
```

Profile efectivo de `android-real` tras el merge:

```yaml
platform: android                  # heredado de android-base
automationName: UiAutomator2       # heredado
autoGrantPermissions: true         # heredado
deviceType: real                   # propio
udid: RZ8N12ABCDE                  # propio
app: ./builds/app-release.apk      # override (gana el hijo)
```

> Verifica el profile resuelto con `tf inspect --profile android-real --json`, que imprime las capabilities ya mergeadas (config + `extends` + flags + `TAPFLOW_*`).

---

## 5. Validacion con zod

Toda la config se valida con un **esquema zod** antes de ejecutar. Tanto `tf doctor` como `tf run` validan al inicio; si la config es invalida, **no se arranca Appium ni se abre sesion** y el comando retorna **exit code 2** (error de entorno/config; ver tabla de exit codes en [Comandos CLI](04-comandos-cli.md)).

Que valida zod:

- **Campos obligatorios**: `project.name` y, por cada profile, una `platform` resoluble (propia o via `extends`).
- **Enums**: `project.framework`, `*.mode`, `artifacts.screenshots`, `deviceType`, `platform`, niveles de log. Un valor fuera del set produce un error con la lista de valores validos.
- **Tipos**: puertos y timeouts son numeros; flags como `enabled`/`autoStart` son booleanos; `app`/`dir` son strings de ruta.
- **Coherencia de profiles**: `extends` debe apuntar a un profile existente y sin ciclos; `defaultProfile` debe existir.
- **Defaults aplicados**: los campos ausentes se rellenan con los defaults de la seccion 3 (p. ej. `appium.port=4723`, `artifacts.screenshots=on-fail`). El objeto resultante esta **completamente normalizado** antes de llegar al motor.

Ejemplo de error claro (enum invalido):

```text
tapflow: config invalida en tapflow.config.yaml

  observability.mirror.mode
    valor recibido: "scrcpy2"
    esperado uno de: scrcpy | web | screenshots

1 error de validacion. Corrige y vuelve a correr 'tf doctor'.
Exit code: 2
```

Ejemplo de error por referencia rota:

```text
tapflow: config invalida en tapflow.config.yaml

  profiles.android-real.extends
    "android-bas" no existe (¿quisiste decir "android-base"?)

Exit code: 2
```

---

## 6. Overrides y precedencia

Un mismo valor se puede fijar en varios lugares. La **precedencia, de mayor a menor**, es:

```text
flag de CLI  >  variable TAPFLOW_*  >  tapflow.config.yaml  >  defaults (zod)
```

```mermaid
graph TD
  D[defaults zod] --> C[tapflow.config.yaml]
  C --> E[variables TAPFLOW_*]
  E --> F[flags de CLI]
  F --> R[valor efectivo]
```

Es decir: los defaults son la base; la config los sobrescribe; las variables `TAPFLOW_*` ganan a la config (utiles en CI sin tocar archivos); y un flag explicito de CLI gana a todo.

### Variables `TAPFLOW_*` soportadas

| Variable | Sobrescribe | Ejemplo |
| --- | --- | --- |
| `TAPFLOW_CONFIG` | ruta del archivo (`--config`) | `/repo/tapflow.config.yaml` |
| `TAPFLOW_PROFILE` | `project.defaultProfile` (`--profile`) | `android-real` |
| `TAPFLOW_DEVICE` | `udid` del profile (`--device`) | `emulator-5554` |
| `TAPFLOW_DASHBOARD_PORT` | `observability.dashboard.port` (`--dashboard-port`) | `4317` |
| `TAPFLOW_REPORT` | `project.defaultReport` (`--report`) | `junit` |
| `TAPFLOW_LOG_LEVEL` | `appium.logLevel` + nivel de pino | `debug` |
| `ANDROID_HOME` | `env.ANDROID_HOME` (compartido con scrcpy) | `/home/elyares/Android/Sdk` |
| `ADB` | `env.ADB` (un solo adb para Appium y scrcpy) | `/home/elyares/Android/Sdk/platform-tools/adb` |

> `ANDROID_HOME`/`ADB` no llevan prefijo `TAPFLOW_` porque son variables estandar del entorno Android que tambien consumen adb y scrcpy directamente. Deben apuntar al **mismo adb** (gotcha verificado). Ver [Entorno Android en Linux](02-entorno-android-linux.md).

Ejemplo de precedencia en accion:

```bash
# config define defaultProfile: android-emulator
export TAPFLOW_PROFILE=android-real     # la variable gana a la config
tf run --profile android-emulator       # ...pero el flag gana a la variable
# -> corre con android-emulator
```

---

## 7. Ejemplos

### 7.1 Minimo (correr en `android-emulator`)

Lo minimo viable para `tf run` sobre un emulador: nombre de proyecto, un profile con plataforma y AVD, y la app. Todo lo demas toma defaults (Appium en `127.0.0.1:4723`, mirror `scrcpy`, dashboard en `4317`, reportes `json`+`junit`).

```yaml
# tapflow.config.yaml (minimo)
project:
  name: mi-app-mobile
  framework: react-native

profiles:
  android-emulator:
    platform: android
    deviceType: emulator
    avd: Pixel_7_API_34
    app: ./builds/app-debug.apk

env:
  ANDROID_HOME: /home/elyares/Android/Sdk
  ADB: /home/elyares/Android/Sdk/platform-tools/adb
```

```bash
tf run --profile android-emulator --watch
```

### 7.2 Completo

Config exhaustiva con todas las secciones, profiles con herencia, observabilidad explicita, multiples reporters e iOS diferido presente.

```yaml
# tapflow.config.yaml (completo)
project:
  name: mi-app-mobile
  framework: react-native
  defaultReport: json
  defaultProfile: android-emulator

appium:
  host: 127.0.0.1
  port: 4723
  basePath: /
  logLevel: info
  autoStart: true

observability:
  mirror:
    enabled: true
    mode: scrcpy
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
    udid: RZ8N12ABCDE
    app: ./builds/app-release.apk

  # iOS: diseñado pero DIFERIDO (requiere macOS/Xcode/WebDriverAgent) -> docs/09
  ios-simulator:
    platform: ios
    automationName: XCUITest
    deviceType: simulator
    deviceName: "iPhone 15"
    app: ./builds/MiApp.app
  ios-real:
    platform: ios
    automationName: XCUITest
    deviceType: real
    udid: "00008110-XXXXXXXXXXXX"
    app: ./builds/MiApp.ipa

artifacts:
  dir: reports
  screenshots: each-step
  video: true
  appiumLog: true
  deviceLog: true

reporters:
  json: true
  junit: true
  allure: true
  html: true

timeouts:
  step: 30000
  implicit: 0
  session: 120000
retries: 1

env:
  ANDROID_HOME: /home/elyares/Android/Sdk
  ADB: /home/elyares/Android/Sdk/platform-tools/adb
  JAVA_HOME: /usr/lib/jvm/java-21-openjdk
```

---

## 8. Enlaces relacionados

- **Profiles y entorno Android**: [Entorno Android en Linux](02-entorno-android-linux.md)
- **Observabilidad (mirror/dashboard)**: [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md)
- **Reporters y artefactos**: [Reportes y artefactos](07-reportes-y-artefactos.md)
- **Flags equivalentes y exit codes**: [Comandos CLI](04-comandos-cli.md)
- **iOS diferido / CI**: [CI/CD e iOS](09-ci-cd-e-ios.md)

---

Navegacion: [Volver al indice](../README.md) | Relacionados: [Entorno Android en Linux](02-entorno-android-linux.md) · [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) · [Reportes y artefactos](07-reportes-y-artefactos.md) · [Comandos CLI](04-comandos-cli.md)
