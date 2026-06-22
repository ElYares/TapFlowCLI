# Comandos de la CLI

*Referencia completa de los comandos del binario `tapflow` (alias `tf`): que hace cada uno, sus flags, ejemplos reales de uso y salida, convenciones globales y codigos de salida.*

Navegacion: [Volver al indice](../README.md) | Relacionados: [Arquitectura](01-arquitectura.md) · [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) · [Referencia de configuracion](10-config-referencia.md)

---

## Vision general

TapFlow es un **runner observable**: la CLI no solo ejecuta pruebas, tambien te deja **ver el flujo de tu app en vivo** mientras corre. Por eso los comandos giran alrededor de dos ejes:

1. **Ejecucion y entorno**: `init`, `doctor`, `devices`, `run`, `inspect`, `logs`, `report`.
2. **Observabilidad en vivo** (prioridad #1 del producto): `watch` (dashboard) y `mirror` (espejo en vivo).

Todos los comandos comparten un nucleo comun: leen `tapflow.config.yaml`, resuelven un *profile*, y emiten/consumen el **event bus** interno (`run.start`, `device.ready`, `step.pass`, `screenshot.captured`, etc.) descrito en [Arquitectura](01-arquitectura.md). El binario se invoca como `tapflow` o con el alias corto `tf`; ambos son equivalentes en todos los ejemplos.

> Nota de alcance: estos docs cubren **Android primero sobre Linux**. Los comandos aceptan `--platform ios`, pero la ejecucion local iOS esta **diferida** (requiere macOS/Xcode/WebDriverAgent) y se delega a CI/cloud. Ver [CI/CD e iOS](09-ci-cd-e-ios.md).

---

## Tabla resumen de comandos

| Comando | Alias util | Descripcion en una linea |
| --- | --- | --- |
| `tf init` | — | Crea la estructura inicial del proyecto (`tapflow.config.yaml`, specs de ejemplo, `selectors.yaml`, `reports/`). |
| `tf doctor` | — | Valida el entorno (Node, npm, Appium, drivers, `ANDROID_HOME`, adb, JDK) y reporta verde/rojo. |
| `tf devices` | — | Lista dispositivos fisicos y emuladores disponibles con udid, tipo y estado. |
| `tf run` | — | Ejecuta los specs contra un dispositivo; opcionalmente abre dashboard y espejo en vivo. |
| `tf watch` | — | Abre solo el **dashboard en tiempo real** y se adjunta a una corrida (o muestra la ultima). |
| `tf mirror` | — | Abre solo el **espejo en vivo** del dispositivo (scrcpy nativo o web). |
| `tf inspect` | — | Abre Appium Inspector o imprime las capabilities resueltas del profile. |
| `tf logs` | — | Captura `adb logcat` a archivo sin correr una prueba. |
| `tf report` | — | Genera/abre reportes desde una carpeta de corrida (`allure serve`, HTML, etc.). |
| `tf clean` | — | Limpia y rota las carpetas de corrida en `reports/` (libera espacio de artefactos antiguos). |

Todos los comandos aceptan las [convenciones globales](#convenciones-globales) (`--config`, variables `TAPFLOW_*`, codigos de salida).

---

## `tf init`

Genera el andamiaje minimo para empezar. Es idempotente: si un archivo ya existe, lo respeta y avisa (no sobrescribe sin `--force`).

### Estructura creada

```text
tapflow.config.yaml          # Config principal (validada con zod)
specs/
  example-login.yaml         # Spec de ejemplo con steps reales
selectors.yaml               # Selectores por plataforma (strategy/value)
reports/
  .gitkeep                   # Carpeta de salidas por corrida (vacia, versionable)
```

### Flags

| Flag | Valores | Default | Descripcion |
| --- | --- | --- | --- |
| `--framework` | `react-native` \| `flutter` \| `native` | `native` | Adapta el spec de ejemplo y los selectores a la convencion del framework. |
| `--force` | — | `false` | Sobrescribe archivos existentes. |

El valor de `--framework` afecta el `example-login.yaml` y los comentarios de `selectors.yaml`:

- `react-native`: selectores **por plataforma** (recordar que `testID` mapea a `resource-id` en Android solo para algunos widgets; ver [Testability Kit](06-testability-kit.md)).
- `flutter`: selectores basados en `Semantics.identifier` (mapea a `resource-id` en Android).
- `native`: selectores por `resource-id` / `accessibility id` segun la app.

### Ejemplo

```bash
tf init --framework react-native
```

Salida:

```text
tapflow init  ·  framework: react-native

  created  tapflow.config.yaml
  created  specs/example-login.yaml
  created  selectors.yaml
  created  reports/.gitkeep

Listo. Siguientes pasos:
  1) tf doctor            # valida tu entorno Android/Linux
  2) tf devices           # confirma que tu dispositivo aparece
  3) tf run --watch       # corre el ejemplo con dashboard + espejo en vivo
```

Si un archivo ya existia:

```text
  skipped  tapflow.config.yaml (ya existe; usa --force para sobrescribir)
```

---

## `tf doctor`

Diagnostica el entorno y dice, item por item, que falta para correr pruebas. Pensado para ser lo primero que ejecutas tras `init`. El detalle de instalacion y configuracion de cada pieza esta en [Entorno Android en Linux](02-entorno-android-linux.md).

### Flags

| Flag | Valores | Default | Descripcion |
| --- | --- | --- | --- |
| `--platform` | `android` \| `ios` | `android` | Plataforma a validar. `ios` solo aplica en macOS; ver [CI/CD e iOS](09-ci-cd-e-ios.md). |
| `--json` | — | `false` | Emite el resultado como JSON (para CI). |
| `--fix` | — | `false` | Intenta acciones seguras (p. ej. `appium driver install uiautomator2`) (a validar). |

### Comprobaciones internas (Android)

`doctor` ejecuta y parsea, entre otros:

| Check | Comando interno | Criterio de exito |
| --- | --- | --- |
| Node.js | `node -v` | En rango `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` (Node 22 LTS recomendado). |
| npm | `npm -v` | `>=10`. |
| Appium | `appium -v` | Appium 3.x (GA agosto 2025). |
| Driver Android | `appium driver list --installed` | `uiautomator2` presente. |
| `ANDROID_HOME` / SDK | variable de entorno + `ls $ANDROID_HOME/platform-tools` | Definida y existente. |
| adb | `adb version` | Disponible; coincide con el adb que usara scrcpy (misma version). |
| JDK | `java -version` / `JAVA_HOME` | JDK presente y `JAVA_HOME` definido. |
| Dispositivo | `adb devices -l` | Al menos un `device` (no `unauthorized`/`offline`). |
| scrcpy (opcional) | `scrcpy --version` | Presente si quieres mirror nativo (no bloqueante). |

> Gotcha verificado: scrcpy y Appium/UiAutomator2 **coexisten** en el mismo dispositivo, pero **deben usar la misma version de adb**. `doctor` advierte si detecta mas de un adb en el `PATH` o un `ANDROID_HOME` inconsistente.

### Ejemplo

```bash
tf doctor --platform android
```

Salida (checklist verde/rojo):

```text
tapflow doctor  ·  platform: android

  [ok]   Node.js            v22.14.0  (rango soportado)
  [ok]   npm                10.9.0
  [ok]   Appium             3.0.1
  [ok]   driver uiautomator2 4.x instalado
  [ok]   ANDROID_HOME        /home/elyares/Android/Sdk
  [ok]   adb                 35.0.2  (unico en PATH)
  [ok]   JAVA_HOME           /usr/lib/jvm/java-21-openjdk
  [warn] scrcpy             no encontrado  (mirror caera a screenshots de Appium)
  [fail] dispositivo         0 dispositivos en estado 'device'

Resumen: 7 ok · 1 warn · 1 fail
Sugerencia: conecta un dispositivo o arranca un emulador y vuelve a correr 'tf doctor'.
```

Cuando hay un `fail`, `doctor` retorna **exit code 2** (error de entorno). Con solo warnings retorna `0`.

---

## `tf devices`

Lista lo que el sistema ve: dispositivos fisicos conectados por USB/red y emuladores (AVDs) disponibles o corriendo. Internamente combina:

- `adb devices -l` para dispositivos conectados (serial, modelo, estado).
- `avdmanager list avd` (o `emulator -list-avds`) para AVDs definidos pero no arrancados.

### Flags

| Flag | Valores | Default | Descripcion |
| --- | --- | --- | --- |
| `--json` | — | `false` | Emite la lista como JSON estructurado. |
| `--only` | `physical` \| `emulator` | (todos) | Filtra por tipo. |

### Ejemplo

```bash
tf devices
```

Salida:

```text
tapflow devices

  UDID / SERIAL            TIPO        ESTADO     MODELO / AVD
  ----------------------   ---------   --------   --------------------------
  RZ8N12ABCDE              physical    device     Samsung SM-G991B (Galaxy S21)
  emulator-5554            emulator    device     Pixel_7_API_34 (corriendo)
  Pixel_6_API_33           emulator    offline    Pixel_6_API_33 (no arrancado)

3 dispositivos (2 listos · 1 sin arrancar)
Tip: usa el serial en 'tf run --device RZ8N12ABCDE'.
```

Con `--json`:

```json
{
  "devices": [
    { "udid": "RZ8N12ABCDE", "type": "physical", "status": "device", "model": "SM-G991B" },
    { "udid": "emulator-5554", "type": "emulator", "status": "device", "avd": "Pixel_7_API_34" },
    { "udid": "Pixel_6_API_33", "type": "emulator", "status": "offline", "avd": "Pixel_6_API_33" }
  ]
}
```

El estado proviene directo de adb: `device` (listo), `unauthorized` (falta aceptar el dialogo de depuracion USB), `offline` (definido pero no disponible).

---

## `tf run`

El comando central: arranca Appium (si hace falta), resuelve el profile y las capabilities, abre la sesion WebdriverIO, e **interpreta los steps** de los specs con el motor propio (no Mocha/Cucumber; ver [Specs y selectores](05-specs-y-selectores.md)). Mientras corre, emite el event bus que alimenta **dashboard**, **espejo en vivo** y **reporteros** de forma simultanea.

### Flags

| Flag | Valores | Default | Descripcion |
| --- | --- | --- | --- |
| `--profile <id>` | nombre de profile en config | `default` | Selecciona el profile (device, app, capabilities). |
| `--spec <glob>` | ruta o glob | `specs/**/*.yaml` | Specs a ejecutar (repetible). |
| `--tag <tag>` | etiqueta | (todos) | Filtra specs/steps por tag (repetible; ej. `--tag smoke`). |
| `--device <udid>` | serial/udid | del profile | Fuerza el dispositivo; **obligatorio si hay varios** conectados. |
| `--app <path>` | ruta a `.apk` | del profile | Sobrescribe la app a instalar/lanzar. |
| `--watch` | — | `false` | Abre **dashboard + espejo en vivo** y deja la sesion observable. |
| `--no-mirror` | — | `false` | Desactiva el espejo (util en CI o si scrcpy/adb dan problemas). |
| `--dashboard-port <n>` | puerto | `4317` | Puerto del servidor web del dashboard. |
| `--record-video` | — | `false` | Graba video de la corrida (artefacto `.mp4` por corrida). |
| `--no-video` | — | `false` | Desactiva la grabacion de video aunque la config la habilite. |
| `--video-engine <appium\|scrcpy>` | `appium` \| `scrcpy` | `appium` | Motor de grabacion de video de la corrida. |
| `--snapshot-dashboard` | — | `false` | Exporta un snapshot estatico del dashboard a la carpeta de corrida. |
| `--screenshots` | `on-fail` \| `each-step` \| `off` | `on-fail` | Politica de captura de screenshots. |
| `--report <fmt>` | `allure` \| `junit` \| `html` \| `json` | `json` | Reporte a emitir (repetible). |
| `--retries <n>` | entero | `0` | Reintentos por spec fallido. |
| `--timeout <ms>` | milisegundos | `30000` | Timeout por step. |
| `--headless` | — | `false` | Sin mirror ni dashboard; solo ejecucion y reportes (modo CI). |

> Precedencia de flags: CLI **sobre** profile **sobre** defaults de config. Las variables `TAPFLOW_*` se aplican antes que los defaults (ver [convenciones globales](#convenciones-globales)).

> Interaccion `--watch` / `--headless`: son mutuamente excluyentes. `--headless` gana e implica `--no-mirror` y dashboard apagado. `--watch` es azucar para "abre dashboard + mirror"; equivale a no pasar `--no-mirror` y dejar el dashboard activo.

### Ejemplos

Correr el ejemplo con observabilidad completa (caso estrella):

```bash
tf run --watch
# abre http://localhost:4317 (dashboard) y la ventana/espejo del dispositivo
```

Suite de humo en un dispositivo concreto, con video y reportes Allure + JUnit:

```bash
tf run \
  --profile android-emulator \
  --tag smoke \
  --device RZ8N12ABCDE \
  --record-video \
  --report allure --report junit
```

Modo CI (sin observabilidad, con reintentos y solo JSON/JUnit):

```bash
tf run --headless --retries 2 --report junit --report json
```

Un spec puntual contra un APK alternativo, capturando screenshot en cada step:

```bash
tf run --spec specs/checkout.yaml --app ./builds/app-staging.apk --screenshots each-step
```

### Salida (resumen al final)

```text
tapflow run  ·  profile: android-emulator  ·  device: emulator-5554

  specs/example-login.yaml
    [pass] launchApp                      0.8s
    [pass] waitForVisible #login-username 1.2s
    [pass] type #login-username           0.3s
    [pass] tap #login-submit              0.4s
    [fail] assertText #welcome-banner     0.6s
           esperado "Hola, Ana"  ·  obtenido "Hola, invitado"
           screenshot: reports/2026-06-20_14-03-11/screenshots/step-05-fail.png

Resultado: 4 pass · 1 fail  (3.3s)
Reportes:  reports/2026-06-20_14-03-11/  (junit.xml, run.json)
Exit code: 1
```

La carpeta por corrida y su contenido (run.json, summary.json, appium.log, screenshots, videos) se documentan en [Reportes y artefactos](07-reportes-y-artefactos.md).

---

## `tf watch`

Abre **solo el dashboard en tiempo real** (panel web con pasos, screenshots y logs streameados via WebSocket), sin lanzar una ejecucion nueva. Se **adjunta** a una corrida activa (escuchando el event bus) o, si no hay ninguna, **muestra la ultima** corrida desde su carpeta de reportes. Detalle del dashboard en [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md).

### Flags

| Flag | Valores | Default | Descripcion |
| --- | --- | --- | --- |
| `--port <n>` | puerto | `4317` | Puerto del servidor del dashboard. |
| `--run <dir>` | carpeta de corrida | ultima | Carga una corrida historica especifica. |
| `--open` | — | `true` | Abre el navegador automaticamente. |

### Ejemplo

```bash
# En una terminal corres la prueba sin abrir el panel:
tf run --no-mirror

# En otra terminal te adjuntas al dashboard:
tf watch
# -> Dashboard en http://localhost:4317  (adjunto a corrida activa)
```

Revisar la ultima corrida ya terminada:

```bash
tf watch --run reports/2026-06-20_14-03-11
```

---

## `tf mirror`

Abre **solo el espejo en vivo** del dispositivo, sin ejecutar pruebas. Util para inspeccionar la app a mano o para tener el espejo abierto antes de lanzar `tf run`.

Modos de espejo (ver detalle y arquitectura en [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md)):

- **Nativo** (`--mode native`): ejecuta `scrcpy` directamente y abre una **ventana local**. Requiere Android 5.0+ (API 21+) y depuracion adb.
- **Web** (`--mode web`): server Node que empuja el binario `scrcpy-server` al dispositivo via adb y multiplexa video/control sobre **un WebSocket** al navegador (enfoque tipo `ws-scrcpy` / `ws-scrcpy-web`).
- **Fallback** (`--mode screenshots`): polling de `takeScreenshot` de Appium enviado por WebSocket. Universal, sin scrcpy, menor fluidez.

### Flags

| Flag | Valores | Default | Descripcion |
| --- | --- | --- | --- |
| `--device <udid>` | serial/udid | del profile | Dispositivo a espejar (obligatorio si hay varios). |
| `--mode` | `native` \| `web` \| `screenshots` | auto | Tipo de espejo. `auto` = nativo si hay scrcpy, si no web, si no screenshots. |
| `--port <n>` | puerto | `4318` | Puerto del server web (modos `web`/`screenshots`). |

### Ejemplos

Ventana nativa local con scrcpy:

```bash
tf mirror --mode native --device RZ8N12ABCDE
```

Espejo en el navegador (sin instalar scrcpy en el host como app de ventana):

```bash
tf mirror --mode web
# -> Espejo en http://localhost:4318
```

---

## `tf inspect`

Ayuda a **construir y depurar selectores**. Dos modos:

1. **Inspector** (`--open`): lanza **Appium Inspector** apuntando a las capabilities del profile, o utiliza el flujo de inspeccion del **Appium service de WebdriverIO** para abrir una sesion interactiva. Permite navegar el arbol de accesibilidad y copiar `resource-id` / `accessibility id`.
2. **Capabilities** (default): imprime las capabilities **ya resueltas** del profile (merge de config + flags + variables `TAPFLOW_*`), sin abrir UI. Ideal para verificar que estas mandando lo que crees.

### Flags

| Flag | Valores | Default | Descripcion |
| --- | --- | --- | --- |
| `--profile <id>` | profile | `default` | Profile cuyas capabilities resolver. |
| `--open` | — | `false` | Abre Appium Inspector / sesion interactiva en vez de imprimir. |
| `--json` | — | `false` | Imprime las capabilities como JSON. |

### Ejemplo

```bash
tf inspect --profile android-emulator --json
```

Salida:

```json
{
  "platformName": "Android",
  "appium:automationName": "UiAutomator2",
  "appium:udid": "emulator-5554",
  "appium:app": "/home/elyares/dev/app/build/app-debug.apk",
  "appium:newCommandTimeout": 120,
  "appium:autoGrantPermissions": true
}
```

Abrir el inspector interactivo:

```bash
tf inspect --profile android-emulator --open
# -> Sesion de inspeccion abierta; navega el arbol y copia los ids estables.
```

> Recordatorio de selectores: para React Native la resolucion debe ser **por plataforma** (en Android `testID` no siempre llega a `resource-id`, p. ej. en `TextInput`). Para Flutter usa `Semantics.identifier`. Ver [Testability Kit](06-testability-kit.md) y [Specs y selectores](05-specs-y-selectores.md).

---

## `tf logs`

Captura logs del dispositivo **sin correr una prueba**: arranca `adb logcat` y lo vuelca a archivo. Sirve para reproducir bugs a mano, capturar contexto de crashes, o tener un `device.log` aparte de las corridas.

### Flags

| Flag | Valores | Default | Descripcion |
| --- | --- | --- | --- |
| `--profile <id>` | profile | `default` | Resuelve el dispositivo (y filtros de paquete) desde el profile. |
| `--device <udid>` | serial/udid | del profile | Dispositivo del que capturar. |
| `--follow` / `-f` | — | `false` | Sigue el log en vivo (tail). Sin esto, captura hasta `Ctrl-C`. |
| `--output <path>` | ruta | `reports/logs/device-<ts>.log` | Archivo de salida. |
| `--filter <expr>` | filtro logcat | (ninguno) | Pasa un filtro a logcat (ej. `*:E` o por tag). |

### Ejemplo

```bash
tf logs --device emulator-5554 --follow --output ./reports/logs/repro.log
```

Salida:

```text
tapflow logs  ·  device: emulator-5554
  escribiendo  ./reports/logs/repro.log   (Ctrl-C para detener)
  06-20 14:10:02.337  E  AndroidRuntime  FATAL EXCEPTION: main
  ...
```

Internamente equivale, simplificando, a:

```bash
adb -s emulator-5554 logcat *:E | tee ./reports/logs/repro.log
```

---

## `tf report`

Genera y/o abre reportes **a partir de una carpeta de corrida** ya existente. No ejecuta pruebas; solo materializa o sirve los artefactos. El formato y contenido de cada reporte se detalla en [Reportes y artefactos](07-reportes-y-artefactos.md).

### Flags

| Flag | Valores | Default | Descripcion |
| --- | --- | --- | --- |
| `--run <dir>` | carpeta de corrida | ultima | Corrida a reportar. |
| `--format` | `allure` \| `html` \| `junit` \| `json` | `allure` | Formato a generar/abrir. |
| `--open` | — | `true` | Abre el reporte en el navegador (cuando aplica). |
| `--out <dir>` | ruta | dentro de la corrida | Destino del reporte generado. |

### Ejemplos

Servir Allure de la ultima corrida:

```bash
tf report --format allure
# internamente: allure serve reports/<ultima>/allure-results
```

Abrir el HTML de una corrida especifica:

```bash
tf report --run reports/2026-06-20_14-03-11 --format html
```

---

## `tf clean`

Limpia y **rota** las carpetas de corrida acumuladas en `reports/`. Util para recuperar espacio en disco (videos y screenshots pesan) sin borrar manualmente cada corrida. Por defecto aplica la politica de retencion de la config (ver `artifacts.retention` en [Referencia de configuracion](10-config-referencia.md)).

### Flags

| Flag | Valores | Default | Descripcion |
| --- | --- | --- | --- |
| `--all` | — | `false` | Borra **todas** las corridas de `reports/` (ignora la retencion configurada). |
| `--keep <n>` | entero | (retencion de config) | Conserva las `n` corridas mas recientes y elimina el resto. |

### Ejemplo

```bash
# Conserva solo las 5 corridas mas recientes en reports/
tf clean --keep 5
```

Borrar todo el historial de corridas:

```bash
tf clean --all
```

---

## Convenciones globales

Aplican a **todos** los comandos.

### `--config`

Apunta a un `tapflow.config.yaml` distinto al del directorio actual:

```bash
tf run --config ./envs/staging.tapflow.config.yaml --tag smoke
```

Tambien se puede fijar con la variable `TAPFLOW_CONFIG`. Si no se especifica, se busca `tapflow.config.yaml` en el directorio actual y hacia arriba. La referencia del archivo esta en [Referencia de configuracion](10-config-referencia.md).

### Variables de entorno `TAPFLOW_*`

Permiten sobrescribir config sin tocar archivos (utiles en CI). Precedencia: **flags CLI > variables `TAPFLOW_*` > config > defaults**.

| Variable | Equivalente | Ejemplo |
| --- | --- | --- |
| `TAPFLOW_CONFIG` | `--config` | `/repo/tapflow.config.yaml` |
| `TAPFLOW_PROFILE` | `--profile` | `android-ci` |
| `TAPFLOW_DEVICE` | `--device` | `emulator-5554` |
| `TAPFLOW_DASHBOARD_PORT` | `--dashboard-port` | `4317` |
| `TAPFLOW_REPORT` | `--report` | `junit` |
| `TAPFLOW_LOG_LEVEL` | (nivel de pino) | `debug` |
| `ADB` / `ANDROID_HOME` | (entorno Android, compartido con scrcpy) | `/home/elyares/Android/Sdk` |

> Recordatorio: para que scrcpy y Appium coexistan sin conflictos, `ADB`/`ANDROID_HOME` deben apuntar al **mismo adb**. Ver [Entorno Android en Linux](02-entorno-android-linux.md).

### Codigos de salida (exit codes)

Estables y pensados para scripting/CI:

| Code | Significado | Cuando |
| --- | --- | --- |
| `0` | OK | Comando completo; en `run`, todos los specs pasaron (warnings no cuentan). |
| `1` | Fallos de prueba | `run` completo pero con uno o mas steps/specs fallidos. |
| `2` | Error de entorno/config | Config invalida (zod), Appium/driver/adb no disponible, `doctor` con `fail`, profile inexistente. |

Ejemplo en CI:

```bash
tf doctor --platform android --json || exit 2
tf run --headless --report junit
# exit 1 -> hubo fallos de test; el pipeline lo marca rojo pero distingue de error de entorno (2)
```

---

Navegacion: [Volver al indice](../README.md) | Relacionados: [Arquitectura](01-arquitectura.md) · [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) · [Referencia de configuracion](10-config-referencia.md)
