# Reportes y artefactos

*Como TapFlow persiste cada corrida en una carpeta autocontenida: estructura, esquemas JSON, reporteros (JSON propio, JUnit, Allure, HTML), video, screenshots, logs, y la relacion con el dashboard en vivo.*

[Volver al indice](../README.md) | Relacionados: [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) · [Arquitectura](01-arquitectura.md) · [Config: referencia](10-config-referencia.md)

---

## 1. Filosofia

Toda corrida de TapFlow produce **una carpeta autocontenida y reproducible**. Si la borras, no queda estado disperso; si la zipeas, alguien puede inspeccionarla offline. Esa carpeta es la materializacion en disco del **EVENT BUS** del runner (ver [Arquitectura](01-arquitectura.md)): los mismos eventos que alimentan el dashboard en vivo (`run.start`, `step.pass`, `screenshot.captured`, `run.end`, etc.) alimentan tambien a los reporteros que escriben estos archivos.

```mermaid
graph TD
  ENG[Motor de pasos] -->|emite eventos| BUS[Event Bus]
  BUS --> JSON[Reporter JSON propio]
  BUS --> JUNIT[Reporter JUnit]
  BUS --> ALLURE[Reporter Allure]
  BUS --> LOGS[Sink de logs]
  BUS --> DASH[Dashboard WebSocket]
  JSON --> DIR[(Carpeta de corrida)]
  JUNIT --> DIR
  ALLURE --> DIR
  LOGS --> DIR
  DASH -.snapshot al final.-> DIR
```

Cada reporter es **un suscriptor del bus**, no un hook acoplado al motor. Esto permite agregar/quitar formatos por config sin tocar el runner.

---

## 2. Estructura de la carpeta por corrida

El nombre de la carpeta se construye como `<fecha>_tapflow_<perfil>_<spec>`, donde `<perfil>` es el profile activo del `tapflow.config.yaml` y `<spec>` el nombre del spec ejecutado. La raiz es configurable via `artifacts.dir` (por defecto `reports/`).

```text
reports/
└── 2026-06-20_tapflow_android-emulator_login/
    ├── run.json              # Evento por evento + metadata completa (machine-readable)
    ├── summary.json          # Resumen plano (status, conteos, duracion) para CI y badges
    ├── appium.log            # logPath del Appium service (stdout/stderr del server)
    ├── device.log            # adb logcat capturado durante la corrida
    ├── junit.xml             # Reporte JUnit (consumo por CI: GitLab/GitHub/Jenkins)
    ├── allure-results/       # JSON crudo de Allure (se renderiza con `allure generate`)
    │   ├── <uuid>-result.json
    │   └── <uuid>-attachment.png
    ├── screenshots/
    │   ├── 001_step_launchApp.png
    │   ├── 002_step_waitForVisible_login_email.png
    │   └── 007_FAIL_assertText_welcome.png
    ├── videos/
    │   └── session.mp4       # solo si --record-video / artifacts.video=true
    ├── traces/
    │   └── commands.json     # traza de comandos WebdriverIO enviados (depuracion)
    └── dashboard/            # snapshot estatico navegable (opcional)
        ├── index.html
        └── data.json
```

Notas:

- `dashboard/` solo se genera con `--snapshot-dashboard` o `artifacts.dashboardSnapshot: true`. Es un export estatico del estado final del dashboard, navegable sin servidor (abrir `index.html`).
- `videos/` y `traces/` pueden no existir segun config; el resto se escribe siempre.
- Los nombres de screenshot llevan prefijo numerico secuencial (orden de ejecucion) + nombre del paso; el prefijo `FAIL_` marca capturas tomadas en el momento del fallo.

---

## 3. Esquema de `summary.json`

`summary.json` es el archivo **plano y estable** pensado para CI, badges y dashboards externos. Sin anidamiento profundo: un parser de shell (`jq`) lo lee de un vistazo.

```json
{
  "schemaVersion": 1,
  "tapflowVersion": "0.1.0",
  "runId": "2026-06-20T18:42:11Z_3f9a2c",
  "status": "failed",
  "profile": "android-emulator",
  "spec": "login",
  "platform": "android",
  "device": {
    "name": "Pixel_7_API_34",
    "udid": "emulator-5554",
    "platformVersion": "14",
    "driver": "uiautomator2"
  },
  "startedAt": "2026-06-20T18:42:11.004Z",
  "endedAt": "2026-06-20T18:42:53.781Z",
  "durationMs": 42777,
  "totals": {
    "steps": 7,
    "passed": 6,
    "failed": 1,
    "skipped": 0
  },
  "artifacts": {
    "runJson": "run.json",
    "junit": "junit.xml",
    "allureResults": "allure-results/",
    "appiumLog": "appium.log",
    "deviceLog": "device.log",
    "commandsTrace": "traces/commands.json",
    "video": "videos/session.mp4",
    "screenshotsDir": "screenshots/",
    "dashboardSnapshot": "dashboard/index.html"
  }
}
```

Reglas de `status`: `passed` si `failed == 0`; `failed` si hay al menos un paso fallido; `error` si el run aborto antes de poder ejecutar pasos (ej. dispositivo no listo); `skipped` si el spec fue filtrado y no corrio nada. Las rutas en `artifacts` son **relativas a la carpeta de la corrida** (portabilidad del zip).

---

## 4. Esquema de `run.json`

`run.json` es el **detalle completo**: la lista ordenada de eventos relevantes del bus, con timing por paso, errores y referencias a artefactos. Es la fuente de verdad para reconstruir la corrida (y para el snapshot del dashboard).

```json
{
  "schemaVersion": 1,
  "runId": "2026-06-20T18:42:11Z_3f9a2c",
  "status": "failed",
  "profile": "android-emulator",
  "spec": "login",
  "platform": "android",
  "device": {
    "name": "Pixel_7_API_34",
    "udid": "emulator-5554",
    "platformVersion": "14",
    "driver": "uiautomator2"
  },
  "app": {
    "package": "com.example.app",
    "activity": ".MainActivity"
  },
  "startedAt": "2026-06-20T18:42:11.004Z",
  "endedAt": "2026-06-20T18:42:53.781Z",
  "durationMs": 42777,
  "totals": { "steps": 7, "passed": 6, "failed": 1, "skipped": 0 },
  "steps": [
    {
      "index": 1,
      "name": "launchApp",
      "selector": null,
      "status": "passed",
      "startedAt": "2026-06-20T18:42:13.210Z",
      "durationMs": 5120,
      "screenshots": ["screenshots/001_step_launchApp.png"],
      "error": null
    },
    {
      "index": 2,
      "name": "waitForVisible",
      "selector": { "platform": "android", "strategy": "id", "value": "login_email" },
      "status": "passed",
      "startedAt": "2026-06-20T18:42:18.331Z",
      "durationMs": 842,
      "screenshots": ["screenshots/002_step_waitForVisible_login_email.png"],
      "error": null
    },
    {
      "index": 7,
      "name": "assertText",
      "selector": { "platform": "android", "strategy": "id", "value": "welcome_title" },
      "status": "failed",
      "startedAt": "2026-06-20T18:42:52.001Z",
      "durationMs": 1780,
      "screenshots": ["screenshots/007_FAIL_assertText_welcome.png"],
      "error": {
        "type": "AssertionError",
        "message": "Expected text 'Bienvenido' but found 'Credenciales invalidas'",
        "expected": "Bienvenido",
        "actual": "Credenciales invalidas",
        "stack": "AssertionError: ...\n    at assertText (..."
      }
    }
  ],
  "logs": { "appium": "appium.log", "device": "device.log" },
  "trace": "traces/commands.json"
}
```

Mapeo evento del bus -> entrada en `run.json`:

| Evento del bus | Efecto en `run.json` |
|---|---|
| `run.start` | crea cabecera (`runId`, `startedAt`, `profile`, `spec`) |
| `device.ready` | rellena bloque `device` |
| `app.launch` | rellena bloque `app` |
| `step.start` | abre objeto `step` con `startedAt` |
| `step.pass` / `step.fail` | cierra el `step` con `status`, `durationMs`, y `error` si aplica |
| `screenshot.captured` | agrega ruta a `step.screenshots[]` |
| `artifact.saved` | actualiza rutas en `logs` / `trace` / `video` |
| `run.end` | rellena `endedAt`, `durationMs`, `totals`, `status` |

---

## 5. Reporteros

Todos los reporteros se alimentan del **mismo event bus** y escriben en la misma carpeta. Se activan/desactivan por config (`artifacts.reporters`).

| Reporter | Cuando usarlo | Salida | Estado |
|---|---|---|---|
| **JSON propio** (`run.json` + `summary.json`) | **Siempre.** Base machine-readable de todo lo demas | `run.json`, `summary.json` | siempre activo (no se puede desactivar) |
| **JUnit** | Integracion con CI (GitLab/GitHub/Jenkins parsean `junit.xml` para marcar el job) | `junit.xml` | activable |
| **Allure** | Reporte rico e interactivo (timeline, attachments, historia entre corridas). Via servicio de WDIO | `allure-results/` (+ `allure generate` para HTML) | activable |
| **HTML** | Artefacto compartible standalone, sin tooling extra del lado del lector | `dashboard/index.html` (snapshot) o HTML propio | activable |

### 5.1 Como se generan desde el bus

```ts
// Pseudocodigo: cada reporter es un suscriptor desacoplado del motor
bus.on('run.start', (e) => reporters.forEach((r) => r.onRunStart(e)));
bus.on('step.start', (e) => reporters.forEach((r) => r.onStepStart(e)));
bus.on('step.pass', (e) => reporters.forEach((r) => r.onStepResult(e)));
bus.on('step.fail', (e) => reporters.forEach((r) => r.onStepResult(e)));
bus.on('screenshot.captured', (e) => reporters.forEach((r) => r.onScreenshot(e)));
bus.on('run.end', (e) => Promise.all(reporters.map((r) => r.onRunEnd(e))));
```

- **JSON propio**: acumula eventos en memoria y hace flush atomico de `run.json`/`summary.json` en `run.end` (escritura a archivo temporal + `rename` para evitar lecturas a mitad de escritura).
- **JUnit**: mapea cada `step.*` a un `<testcase>`; un `step.fail` produce `<failure>` con `message` y stack. El spec completo es un `<testsuite>`.
- **Allure**: **DECISION DE DISENO** — se emite via el servicio Allure de WebdriverIO (`@wdio/allure-reporter`), que escribe `allure-results/`. Los screenshots de fallo se adjuntan como attachments. El HTML final NO lo genera TapFlow; se produce con `allure generate allure-results -o allure-report` (en CI, ver seccion 11).
- **HTML compartible**: en MVP reutilizamos el **snapshot estatico del dashboard** (`dashboard/`) como HTML compartible. Un reporter HTML propio dedicado es **(a validar)** segun feedback.

> JUnit (`junit.xml`): el mapeo paso->testcase es una decision de TapFlow. La granularidad exacta (un testcase por paso vs. uno por spec con steps como anotaciones) queda **(a validar)** con como tu CI agrega resultados.

---

## 6. Captura de video

TapFlow ofrece **dos motores de grabacion**, seleccionables por config. Se activa con `--record-video` (flag CLI) o `artifacts.video: true`.

| Motor | Como funciona | Pros | Contras | Cuando |
|---|---|---|---|---|
| **Appium screen recording** | `driver.startRecordingScreen()` / `stopRecordingScreen()` del driver UiAutomator2; devuelve base64 que se decodifica a `videos/session.mp4` | No necesita binarios extra; portable; integrado al ciclo de sesion | Limites de duracion/tamano del driver; calidad/fps moderados; puede impactar timing en runs largos | Default robusto, CI, cuando no hay scrcpy |
| **scrcpy + ffmpeg** | Se captura el **mismo stream de scrcpy** del live mirror y se reencoda con `ffmpeg` a `videos/session.mp4` | Reutiliza el stream ya activo del mirror (sin doble captura); alta calidad/fps; multi-codec | Requiere scrcpy/adb correctos y ffmpeg instalado; mas piezas que pueden fallar | Cuando el live mirror ya esta corriendo (modo observable) |

Detalles y coexistencia con el mirror en [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md). Recordatorio de los HECHOS VERIFICADOS: scrcpy y Appium/UiAutomator2 **coexisten** (scrcpy solo espeja el display), pero ambos deben usar la **misma version de adb** y especificar el serial cuando hay varios dispositivos.

```bash
# Activar grabacion (cualquiera de las dos vias)
tapflow run login --profile android-emulator --record-video
tf run login -p android-emulator --record-video --video-engine scrcpy
```

```yaml
# tapflow.config.yaml
artifacts:
  video: true
  videoEngine: appium   # appium | scrcpy
```

> Trade-off de fondo: el motor `appium` es **siempre disponible** pero mas pobre; el motor `scrcpy` es de mas calidad pero **solo cuando el stream del mirror esta activo**. Si pides `scrcpy` sin mirror activo, TapFlow puede levantar el stream solo para grabar o caer al motor `appium` (politica de fallback **(a validar)**).

---

## 7. Screenshots

Las screenshots se capturan via `driver.takeScreenshot()` y se controlan por config:

```yaml
artifacts:
  screenshots: on-fail   # off | on-fail | each-step
```

| Modo | Comportamiento |
|---|---|
| `off` | No se guardan screenshots en disco (el dashboard en vivo puede seguir mostrando frames del mirror) |
| `on-fail` | Solo se captura en el momento de `step.fail` (default recomendado: bajo costo) |
| `each-step` | Una captura por paso (`step.pass` y `step.fail`) — util para diff visual y demos |

**Nombrado**: `<NNN>_<estado?>_<paso>_<selector?>.png`, p. ej. `007_FAIL_assertText_welcome.png`. El prefijo numerico preserva el orden; `FAIL_` marca capturas de fallo.

**Relacion con el dashboard**: las **mismas imagenes** que se streamean en vivo al dashboard (evento `screenshot.captured`) son las que se guardan en `screenshots/`. No hay doble captura: el evento lleva el buffer/ruta y los suscriptores (dashboard y reporter JSON) lo consumen. Asi, lo que viste en vivo es exactamente lo que queda persistido. Ver [Observabilidad](03-observabilidad-mirror-dashboard.md).

```mermaid
sequenceDiagram
  participant E as Motor
  participant B as Event Bus
  participant D as Dashboard (WS)
  participant R as Reporter JSON
  E->>B: screenshot.captured (paso 7, FAIL, buffer)
  B->>D: stream frame en vivo
  B->>R: guardar screenshots/007_FAIL_assertText_welcome.png
  R-->>B: artifact.saved (ruta)
```

---

## 8. Logs y traza de comandos

| Archivo | Origen | Como se captura |
|---|---|---|
| `appium.log` | Appium server | `logPath` del Appium service (WDIO) apuntando a la carpeta de la corrida |
| `device.log` | logcat del dispositivo | `adb logcat -c` al inicio (limpia buffer) + `adb logcat > device.log` durante la sesion |
| `traces/commands.json` | Comandos WebdriverIO | Hook `beforeCommand`/`afterCommand` que registra comando, args (saneados), duracion y resultado |

```bash
# device.log: limpiar buffer e iniciar captura ligada al serial
adb -s emulator-5554 logcat -c
adb -s emulator-5554 logcat > reports/2026-06-20_tapflow_android-emulator_login/device.log
```

Ejemplo de `traces/commands.json` (para depurar **por que** un selector no resolvio o un comando tardo):

```json
{
  "runId": "2026-06-20T18:42:11Z_3f9a2c",
  "commands": [
    {
      "ts": "2026-06-20T18:42:18.331Z",
      "command": "findElement",
      "args": { "using": "id", "value": "login_email" },
      "durationMs": 312,
      "ok": true
    },
    {
      "ts": "2026-06-20T18:42:52.001Z",
      "command": "getText",
      "args": { "elementId": "ab12..." },
      "durationMs": 88,
      "ok": true,
      "result": "Credenciales invalidas"
    }
  ]
}
```

> Saneo: `commands.json` no debe registrar valores sensibles (passwords escritos con `type`). Los pasos que manejen secretos se enmascaran (`"value": "***"`). Politica exacta de enmascarado **(a validar)** segun convencion de specs.

---

## 9. Integracion con el dashboard

El dashboard en tiempo real **no es un consumidor especial**: es otro suscriptor del event bus que retransmite los eventos por WebSocket al navegador (ver [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md)). Esto garantiza coherencia: el dashboard en vivo y los reportes en disco describen **la misma corrida desde la misma fuente**.

Al terminar la corrida (`run.end`), con `--snapshot-dashboard` / `artifacts.dashboardSnapshot: true`, el dashboard exporta un **snapshot estatico navegable** a `dashboard/`:

- `dashboard/data.json`: el estado final (equivalente a `run.json` mas thumbnails embebidos o referenciados).
- `dashboard/index.html`: visor estatico que carga `data.json` y muestra pasos, timing, screenshots y enlaces a logs/video, **sin necesitar servidor**.

Asi, alguien que recibe el zip de la corrida abre `dashboard/index.html` y revive el flujo (pasos + screenshots + resultado) sin instalar nada — y para un reporte rico con historico usa Allure.

---

## 10. Retencion y limpieza

Las carpetas de corrida (sobre todo con video) crecen rapido. TapFlow aplica una politica configurable:

```yaml
artifacts:
  dir: reports
  retention:
    maxRuns: 20          # conserva las ultimas N corridas
    maxAgeDays: 14       # borra corridas mas viejas que N dias
    maxTotalMB: 2048     # tope de tamano total; borra las mas viejas hasta cumplir
```

| Mecanismo | Efecto |
|---|---|
| `--keep` (flag CLI) | Marca la corrida actual como **no elegible** para limpieza automatica (la fija) |
| `tapflow clean` | Aplica la politica de retencion ahora (borra lo que exceda) |
| `tapflow clean --all` | Borra **todas** las corridas (excepto las marcadas con `--keep`) |
| `--no-video` / `artifacts.video=false` | Evita el mayor contribuyente de tamano cuando no necesitas grabacion |

> Los videos son el artefacto mas pesado; por defecto se recomienda `video: false` en local y activarlo puntualmente con `--record-video`. La politica de retencion corre **despues** de `run.end` para no borrar la corrida recien creada. Detalles de flags en [Comandos CLI](04-comandos-cli.md).

---

## 11. CI: subir artefactos y publicar Allure

En CI, la carpeta de la corrida se sube como **artefacto del job** y `junit.xml` se reporta al runner para marcar pass/fail. Allure se renderiza a HTML como paso aparte y se publica (Pages o servidor).

```bash
# 1) Correr (en CI, sin mirror; video opcional segun costo)
tapflow run login --profile ci-android --report junit --report allure --report json

# 2) Renderizar Allure a HTML estatico
npx allure generate reports/*/allure-results --clean -o allure-report

# 3) Subir artefactos del job (ejemplo GitHub Actions)
#    - reports/**      (carpeta autocontenida por corrida)
#    - allure-report/  (HTML navegable)
#    y reportar reports/*/junit.xml al test summary del CI
```

Recomendaciones CI (detalle completo en [CI/CD e iOS](09-ci-cd-e-ios.md)):

- **Siempre** subir `summary.json` y `junit.xml` (ligeros, los consume el CI).
- Subir `screenshots/` y `traces/commands.json` para depurar fallos.
- Video **on-failure** o desactivado por defecto (tamano); activar en runs de debug.
- Para historico de Allure (tendencias entre corridas) preservar `allure-results` previos o usar el plugin de history de Allure. Configuracion concreta del historico **(a validar)** segun proveedor de CI.

---

[Volver al indice](../README.md) | Relacionados: [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) · [Arquitectura](01-arquitectura.md) · [Config: referencia](10-config-referencia.md)
