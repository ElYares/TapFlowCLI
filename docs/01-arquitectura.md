# Arquitectura

*Vision general de la arquitectura de TapFlow: capas, modulos, el event bus que une observabilidad y reportes, y el flujo interno de una corrida observable.*

[Volver al indice](../README.md) | Relacionados: [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) | [Comandos CLI](04-comandos-cli.md) | [Reportes y artefactos](07-reportes-y-artefactos.md)

---

## Vision general

TapFlow es un **runner observable**: no se limita a ejecutar pruebas, sino que expone el flujo de la app en vivo mientras corre. La arquitectura esta disenada alrededor de esa tesis. Hay una sola pieza central, el **event bus**, que recibe todo lo que sucede durante una corrida y lo reparte simultaneamente a tres consumidores: el **dashboard en tiempo real**, los **reporters** (Allure/JUnit/JSON/HTML) y los **logs**. El **live mirror** corre en paralelo, espejando el display fisico del dispositivo.

El diseno es agnostico de framework de app: Android primero sobre Linux, con drivers para React Native, Flutter y nativo, todos apoyados en identificadores estables de accesibilidad (`resource-id` / accessibility id). iOS se disena pero se difiere (ver [CI/CD e iOS](09-ci-cd-e-ios.md)).

```mermaid
graph TD
  CLI["CLI (commander)<br/>tapflow / tf"] --> CORE["core"]
  CORE --> DRIVERS["drivers<br/>android · ios* · flutter · react-native"]
  CORE --> SELECTORS["selectors<br/>resolver + map"]
  CORE --> OBS["observability<br/>mirror + dashboard"]
  CORE --> REPORTERS["reporters<br/>junit · allure · html · json"]
  CORE --> LOGS["logs<br/>adb-logcat · ios-syslog*"]
  CORE --> BUS(("event-bus"))
  BUS -.-> OBS
  BUS -.-> REPORTERS
  BUS -.-> LOGS
```

`*` = diferido (iOS / ios-syslog). Las flechas punteadas representan el fan-out de eventos: el `core` orquesta, pero `observability`, `reporters` y `logs` se alimentan reactivamente del bus.

---

## Capas y modulos

### CLI (`src/cli/`)
Capa delgada construida con **commander**. Define los comandos (`init`, `doctor`, `devices`, `run`, `inspect`, `logs`, `report`, `clean`), parsea flags, resuelve la ruta de `tapflow.config.yaml` y delega TODO el trabajo al `core`. No contiene logica de negocio: traduce intencion del usuario a una invocacion del runner. Detalle en [Comandos CLI](04-comandos-cli.md).

### core (`src/core/`)
El cerebro de TapFlow. Modulos:

| Modulo | Responsabilidad |
|---|---|
| `config-loader` | Carga `tapflow.config.yaml`, hace merge con defaults y env (`TAPFLOW_*`), y **valida con zod**. Falla temprano y claro. Ver [Config: referencia](10-config-referencia.md). |
| `device-detector` | Descubre dispositivos/emuladores via `adb devices` (execa). Resuelve el `serial` cuando hay varios conectados. Alimenta `devices` y `doctor`. |
| `appium-server` | Gestiona el ciclo de vida del servidor Appium (auto-start o gestion explicita; ver mas abajo). |
| `runner` | **Interprete de pasos propio sobre WebdriverIO**. Lee el spec, mapea cada step a llamadas WDIO, emite eventos al bus. No usa Mocha/Cucumber para specs YAML (decision de diseno). |
| `artifact-manager` | Crea la carpeta de la corrida, guarda screenshots, videos, traces, logs y reportes. Emite `artifact.saved`. |
| `event-bus` | Emisor central de eventos tipados. Pieza que une observabilidad, reporters y logs. |
| `logger` | Logger estructurado con **pino**. Cada `log.line` del bus tambien se persiste. |

### drivers (`src/drivers/`)
Abstraen las particularidades de cada plataforma/framework sobre WebdriverIO + Appium 3:

| Driver | Estado | Notas |
|---|---|---|
| `android/uiautomator2` | Activo (baseline) | Driver oficial `uiautomator2`. Camino principal del MVP. |
| `ios/xcuitest` | **Diferido** | Solo macOS (Xcode + WebDriverAgent). Se disena, se ejecuta en CI/cloud. |
| `flutter` | Activo (blackbox) | MVP via UiAutomator2 + `Semantics.identifier` (Flutter 3.19+). Para acceso profundo al arbol, preferir `appium-flutter-integration-driver` (no el legacy `appium-flutter-driver`). |
| `react-native` | Activo | Resolucion de selectores **por plataforma**: en Android `testID` -> `resource-id` para View/Text/Button pero **no** para TextInput. Ver [Testability kit](06-testability-kit.md). |

### selectors (`src/selectors/`)
- `selector-map`: carga `selectors.yaml` (estrategia + valor por plataforma).
- `selector-resolver`: dado un `key` logico y la plataforma activa, resuelve la estrategia concreta de WebdriverIO. **Nunca asume** accessibility id para ambas plataformas. Detalle en [Specs y selectores](05-specs-y-selectores.md).

### observability (`src/observability/`)
La prioridad #1 del producto. Dos subsistemas:
- `mirror`: live mirror del display (estilo scrcpy) hacia el navegador o ventana nativa. Fallback universal: polling de `takeScreenshot` de Appium por WebSocket.
- `dashboard-server`: panel web que consume el event bus por WebSocket y renderiza pasos, screenshots y logs en vivo. El frontend vive en `src/observability/web/`.

Detalle completo en [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md).

### reporters (`src/reporters/`)
Consumidores del event bus. Emiten directamente desde el motor (sin depender de Mocha): `junit` (junit.xml), `allure` (allure-results), `html` (reporte estatico navegable), `json` (formato propio: run.json/summary.json). Ver [Reportes y artefactos](07-reportes-y-artefactos.md).

### logs (`src/logs/`)
- `adb-logcat`: streamea logcat del dispositivo Android (execa) y emite cada linea como `log.line`.
- `ios-syslog`: **diferido**, mismo contrato para cuando iOS este activo.

---

## EVENT BUS

El event bus es el corazon de la arquitectura observable. El `runner` y los subsistemas emiten eventos tipados; el bus los reparte (fan-out) a todos los consumidores suscritos. Un **mismo stream** alimenta el dashboard, los reporters y los logs, garantizando que lo que ves en vivo y lo que queda en el reporte sean exactamente lo mismo.

### Catalogo de eventos

| Evento | Cuando se emite | Payload (esquema) |
|---|---|---|
| `run.start` | Inicio de la corrida | `{ runId, specPath, profile, startedAt }` |
| `device.ready` | Dispositivo validado y disponible | `{ serial, platform, name }` |
| `app.launch` | App instalada/abierta | `{ appId, activity? }` |
| `step.start` | Antes de ejecutar un step | `{ stepId, action, args }` |
| `step.pass` | Step exitoso | `{ stepId, durationMs }` |
| `step.fail` | Step fallido | `{ stepId, error, screenshotPath? }` |
| `screenshot.captured` | Captura tomada | `{ stepId?, path, takenAt }` |
| `log.line` | Linea de logcat/app | `{ source, level, message, ts }` |
| `artifact.saved` | Artefacto persistido | `{ kind, path }` |
| `run.end` | Fin de la corrida | `{ runId, status, totals, endedAt }` |

### Fan-out del bus

```mermaid
graph TD
  RUNNER["runner"] -->|emit| BUS(("event-bus"))
  LOGSRC["adb-logcat"] -->|log.line| BUS
  OBSCAP["mirror / capture"] -->|screenshot.captured| BUS
  BUS --> DASH["dashboard-server<br/>(WebSocket → web UI)"]
  BUS --> REP["reporters<br/>junit · allure · html · json"]
  BUS --> LOG["logger (pino)<br/>+ persistencia"]
```

El contrato del bus es la **fuente unica de verdad** del estado de una corrida. Agregar un consumidor nuevo (por ejemplo un exporter a un servicio externo) es solo suscribirse; no requiere tocar el runner.

---

## Flujo interno de ejecucion

La secuencia de una corrida `tapflow run` integra la capa de observabilidad desde el arranque, no al final.

```mermaid
sequenceDiagram
  participant U as Usuario (CLI)
  participant C as core/runner
  participant CFG as config-loader
  participant DEV as device-detector
  participant AP as appium-server
  participant OBS as observability
  participant LOG as logs (adb-logcat)
  participant WDIO as WebdriverIO/driver
  participant BUS as event-bus
  participant REP as reporters

  U->>C: tapflow run spec.yaml --profile android
  C->>CFG: cargar + validar (zod)
  CFG-->>C: config + profile resuelto
  C->>DEV: validar device (serial)
  DEV-->>C: device.ready
  C->>BUS: run.start
  C->>AP: levantar Appium (auto-start / execa)
  AP-->>C: servidor listo
  C->>LOG: iniciar captura logcat
  C->>OBS: iniciar mirror + dashboard
  OBS-->>BUS: suscrito (WebSocket)
  C->>WDIO: instalar/abrir app
  WDIO-->>BUS: app.launch
  loop por cada step
    C->>BUS: step.start
    C->>WDIO: ejecutar accion (tap/type/waitForVisible/...)
    C->>WDIO: takeScreenshot
    WDIO-->>BUS: screenshot.captured
    BUS-->>OBS: stream al dashboard (vivo)
    C->>BUS: step.pass / step.fail
  end
  C->>WDIO: cerrar sesion
  C->>AP: cerrar Appium
  C->>LOG: detener captura
  C->>OBS: cerrar mirror + dashboard
  C->>BUS: run.end
  BUS-->>REP: generar reportes (junit/allure/html/json)
```

Puntos clave:
- **Observabilidad arranca antes de la app**: mirror y dashboard estan suscritos al bus desde `run.start`, asi capturan el ciclo completo.
- **Cada step emite y se mide**: `step.start` -> ejecucion -> `screenshot.captured` -> `step.pass`/`step.fail`. El dashboard recibe el stream en tiempo real.
- **Reportes al final**: los reporters acumulan eventos durante la corrida y materializan los artefactos en `run.end`.

---

## Estructura de carpetas del proyecto

Actualizada respecto al plan original: config renombrada a `tapflow.config.yaml`, binario `tapflow`, y `observability/` + `event-bus.ts` como ciudadanos de primera clase.

```text
tapflow/
├── package.json                 # bin: { "tapflow": "...", "tf": "..." }
├── tapflow.config.yaml          # config del proyecto (antes qa-mobile.config.yaml)
├── tsconfig.json
├── src/
│   ├── index.ts                 # entrypoint del binario
│   ├── cli/
│   │   ├── index.ts             # commander: registra comandos
│   │   └── commands/
│   │       ├── init.ts
│   │       ├── doctor.ts
│   │       ├── devices.ts
│   │       ├── run.ts
│   │       ├── inspect.ts
│   │       ├── logs.ts
│   │       └── report.ts
│   ├── core/
│   │   ├── config-loader.ts     # zod
│   │   ├── device-detector.ts
│   │   ├── appium-server.ts     # lifecycle (execa / WDIO appium service)
│   │   ├── runner.ts            # interprete de pasos sobre WebdriverIO
│   │   ├── artifact-manager.ts
│   │   ├── event-bus.ts         # <-- pieza central
│   │   └── logger.ts            # pino
│   ├── drivers/
│   │   ├── android/uiautomator2.ts
│   │   ├── ios/xcuitest.ts      # diferido
│   │   ├── flutter/index.ts
│   │   └── react-native/index.ts
│   ├── selectors/
│   │   ├── selector-map.ts      # carga selectors.yaml
│   │   └── selector-resolver.ts # estrategia por plataforma
│   ├── observability/
│   │   ├── mirror.ts            # live mirror (scrcpy / fallback screenshots)
│   │   ├── dashboard-server.ts  # WebSocket + servidor web
│   │   └── web/                 # frontend del dashboard
│   ├── reporters/
│   │   ├── junit.ts
│   │   ├── allure.ts
│   │   ├── html.ts
│   │   └── json.ts
│   └── logs/
│       ├── adb-logcat.ts
│       └── ios-syslog.ts        # diferido
└── docs/                        # esta documentacion
```

---

## Decisiones de stack

Alineadas a los hechos verificados de junio 2026 (Appium 3 como baseline).

| Capa | Herramienta | Por que |
|---|---|---|
| Runtime | Node.js (`^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0`, 22 LTS recomendado) + npm `>=10` | Requisito de Appium 3 GA. |
| Lenguaje | TypeScript | Tipado fuerte para el contrato del event bus y los drivers. |
| CLI | commander | Estandar maduro para comandos/subcomandos y flags. |
| Validacion config | zod | Validacion en runtime + tipos inferidos; falla temprano con mensajes claros. |
| Automatizacion | Appium 3 (GA ago-2025) | Driver `uiautomator2` (Android), `xcuitest` (iOS, diferido). Migracion 2->3 oficial disponible. |
| Cliente de automatizacion | WebdriverIO | Base sobre la que se construye el interprete de pasos propio. |
| Procesos externos | execa | Gestionar `adb`, `scrcpy`, lifecycle de Appium con control de stdio/serial. |
| Logging | pino | Logs estructurados de alto rendimiento; integra con `log.line` del bus. |
| Reportes | Allure + JUnit + HTML + JSON propio | Cobertura CI (JUnit), exploracion rica (Allure/HTML) y formato propio para el dashboard. |
| Live mirror | scrcpy / ws-scrcpy(-web); fallback screenshots Appium | Espejo de video por WebSocket; fallback universal sin scrcpy. |

---

## Lifecycle de Appium

Hay dos estrategias para gestionar el servidor Appium durante una corrida:

| Estrategia | Como funciona | Pros | Contras |
|---|---|---|---|
| **Auto-start (WDIO appium service)** | El service de WebdriverIO levanta Appium como proceso hijo, configura `logPath`, espera readiness y lo apaga al final. | Menos codigo propio; logs y readiness gestionados; integracion natural con la sesion WDIO. | Menos control fino sobre flags/serial; acoplado al ciclo de vida de WDIO. |
| **Gestion con execa** | TapFlow lanza/mata el binario `appium` directamente, controlando puerto, base-path, drivers y serial. | Control total (puerto, `--allow-insecure`, serial cuando hay varios devices); facil de instrumentar contra el event bus. | Hay que implementar readiness polling, captura de logs y teardown robusto. |

**Recomendacion**: usar **auto-start via WDIO appium service por defecto** (menos superficie de error, logs a `logPath` que `artifact-manager` recoge), y exponer un modo **execa explicito** para escenarios avanzados (multiples devices, puertos fijos, CI que ya tiene un Appium externo). En ambos casos, respetar el gotcha de Android: **misma version de adb** (controlada via `ADB`/`ANDROID_HOME`) para que scrcpy y UiAutomator2 coexistan, y especificar el `serial` cuando hay varios dispositivos. Ver [Entorno Android en Linux](02-entorno-android-linux.md).

---

## Extensibilidad

El diseno tiene puntos de extension claros para crecer sin reescribir el core:

- **Nuevas acciones de spec**: el interprete de pasos resuelve cada `action` contra un registro de handlers. Agregar `swipe`, `scrollIntoView`, etc. es registrar un handler nuevo que use WebdriverIO y emita los eventos `step.*`. Detalle en [Specs y selectores](05-specs-y-selectores.md).
- **Nuevos reporters**: cualquier modulo que se suscriba al event bus puede materializar un formato nuevo (por ejemplo un POST a un dashboard remoto). No requiere tocar el runner.
- **Nuevos drivers**: la abstraccion de `drivers/` permite sumar plataformas/frameworks (p. ej. el `appium-flutter-integration-driver` para acceso profundo al arbol Flutter) sin cambiar el motor de pasos.
- **Plugins**: el event bus + un registro de handlers son la base para un sistema de plugins futuro (a validar el contrato publico exacto).

### CI/CD encaja sin fricciones
En CI la observabilidad en vivo no aplica: se corre **headless, sin mirror ni dashboard**. El mismo event bus sigue alimentando los reporters (JUnit para gating, Allure/JSON como artefactos) y los logs. La diferencia es solo no suscribir `observability`. iOS se ejecuta en runners macOS/device farm en este modo. Ver [CI/CD e iOS](09-ci-cd-e-ios.md).

---

## Como compila el YAML a llamadas WebdriverIO

Cada spec YAML describe pasos declarativos (`launchApp`, `waitForVisible`, `type`, `tap`, `assertText`, ...). El `runner` los interpreta asi (resumen; el detalle vive en [Specs y selectores](05-specs-y-selectores.md)):

1. Parsea el step y resuelve su `action` contra el registro de handlers.
2. Si el step referencia un selector logico, `selector-resolver` lo traduce a la estrategia WDIO concreta **segun la plataforma activa**.
3. Emite `step.start`, ejecuta la llamada WebdriverIO correspondiente (`$(...).waitForDisplayed()`, `setValue()`, `click()`, etc.), captura screenshot y emite `step.pass`/`step.fail`.

Ejemplo conceptual de la traduccion:

```yaml
# spec.yaml
steps:
  - tap: { target: loginButton }
  - type: { target: emailField, text: "qa@tapflow.dev" }
```

```ts
// interpretacion interna (conceptual)
const el = await driver.$(resolveSelector("loginButton", platform));
await el.click();                       // tap
const input = await driver.$(resolveSelector("emailField", platform));
await input.setValue("qa@tapflow.dev"); // type
```

No se usa Mocha/Cucumber para specs YAML; eso aplica solo al modo TypeScript avanzado (decision de diseno).

---

[Volver al indice](../README.md) | Relacionados: [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) | [Comandos CLI](04-comandos-cli.md) | [Reportes y artefactos](07-reportes-y-artefactos.md)
