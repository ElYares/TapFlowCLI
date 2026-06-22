# Roadmap y MVPs

_Plan de entregas de TapFlow priorizando la observabilidad en vivo (mirror + dashboard) desde el primer MVP, no al final._

[Volver al indice](../README.md) | Relacionados: [03 - Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) - [06 - Testability kit](06-testability-kit.md) - [09 - CI/CD e iOS](09-ci-cd-e-ios.md)

---

## Principio rector: la observabilidad entra en el MVP1

El NORTH STAR de TapFlow es ser un **runner observable**: el usuario quiere **ver el flujo de su app en vivo** mientras corre la prueba. Por eso el cambio mas importante respecto al plan original es de **secuenciacion**:

| Plan original | Plan TapFlow |
|---|---|
| MVP1 = "Android funcional" (correr specs y emitir reportes). Mirror y dashboard quedaban para fases tardias o no estaban planificados. | MVP1 = "Android **observable**". El mirror nativo y el dashboard en tiempo real con stream de screenshots forman parte del primer entregable, junto al motor de specs. |

Justificacion tecnica: la observabilidad se apoya en el **EVENT BUS** (ver [01 - Arquitectura](01-arquitectura.md)), que es la misma pieza que alimenta los reportes. Construir el bus tarde obligaria a reescribir el motor; construirlo en el MVP1 es barato y desbloquea dashboard, reportes y logs de una sola vez. Diferir la observabilidad seria diferir el diferenciador del producto.

Dos consecuencias de diseno:

1. **El EVENT BUS es fundacional.** Cualquier feature posterior (video, Allure, step-through, paralelismo) se modela como un nuevo consumidor o un nuevo tipo de evento, no como un parche al motor.
2. **El mirror tiene una rampa.** En MVP1 se entrega el mirror **nativo** (proceso `scrcpy` local, barato y robusto) y el **screenshot-stream** embebido en el dashboard (fallback universal via `takeScreenshot` de Appium). El mirror **web embebido** (ws-scrcpy / WebCodecs), mas complejo, llega en MVP2.

---

## MVP1 — Android observable

**Objetivo:** correr un spec YAML contra un dispositivo/emulador Android en Linux y **ver el flujo en vivo** (mirror + dashboard) mientras se ejecuta, con reportes basicos al final.

### Alcance

| Area | Incluido en MVP1 |
|---|---|
| Comandos | `tf init`, `tf doctor`, `tf devices`, `tf run`, `tf mirror` |
| Automatizacion | Appium 3 (GA) + driver **uiautomator2**; cliente WebdriverIO |
| Config | `tapflow.config.yaml` validado con zod (bloques `project`, `appium`, `profiles`, `artifacts`) |
| Specs | interprete de pasos propio sobre WebdriverIO (ver [05 - Specs y selectores](05-specs-y-selectores.md)); acciones core: `launchApp`, `waitForVisible`, `tap`, `type`, `assertText` |
| Selectores | `selectors.yaml` con `strategy`/`value` por plataforma (Android resuelto; iOS solo declarado) |
| EVENT BUS | bus interno emitiendo `run.start`, `device.ready`, `app.launch`, `step.start`, `step.pass`, `step.fail`, `screenshot.captured`, `log.line`, `artifact.saved`, `run.end` |
| Dashboard | panel web en tiempo real via WebSocket: lista de pasos con estado, **screenshot-stream**, logs streameados |
| Mirror | **nativo** con `tf mirror` (ejecuta `scrcpy` local); flag `--watch` en `tf run` para lanzar el mirror junto a la corrida |
| Logs | captura de `adb logcat` del dispositivo, multiplexada al EVENT BUS (`log.line`) |
| Reportes | **JUnit** (`junit.xml`) + **JSON propio** (`run.json`, `summary.json`) por corrida |

### Notas tecnicas

- **Coexistencia scrcpy + Appium.** Ambos espejan/manejan el mismo dispositivo sin conflicto (scrcpy solo espeja el display; Appium maneja la UI). Gotcha a respetar desde MVP1: **misma version de adb** para ambos (controlar via variable de entorno `ADB` o un unico `ANDROID_HOME`) y **especificar el serial** cuando hay varios dispositivos. Detalle en [02 - Entorno Android en Linux](02-entorno-android-linux.md).
- **Mirror nativo primero.** `scrcpy` directo da una ventana local de alta calidad con minimo esfuerzo; el mirror web embebido (mas piezas: server Node que empuja `scrcpy-server`, WebSocket de video/control) se difiere a MVP2.
- **Screenshot-stream como base.** El dashboard del MVP1 no depende de scrcpy: hace polling de `takeScreenshot` de Appium y lo emite por WebSocket. Es el fallback universal y funciona en cualquier dispositivo Android 5.0+ (API 21+) con adb debugging.

### Ejemplo de uso (MVP1)

```bash
# Verificar entorno (Node, npm, appium, driver uiautomator2, ANDROID_HOME, JAVA_HOME, adb)
tf doctor

# Listar dispositivos/emuladores conectados
tf devices

# Correr un spec con dashboard en vivo y mirror nativo
tf run specs/login.yaml --profile android-emulator --watch
# -> abre el dashboard (http://localhost:PORT) y la ventana scrcpy
```

```yaml
# specs/login.yaml (acciones core del MVP1)
name: Login basico
steps:
  - launchApp
  - waitForVisible: { target: login.email }
  - type: { target: login.email, text: "qa@tapflow.dev" }
  - type: { target: login.password, text: "secret" }
  - tap: { target: login.submit }
  - assertText: { target: home.greeting, equals: "Bienvenido" }
```

### Criterio de aceptacion (MVP1)

- En una Arch Linux limpia con Android SDK + emulador, `tf doctor` pasa todas las verificaciones de Android.
- `tf run <spec> --watch` ejecuta el spec contra el emulador, **abre el dashboard** mostrando pasos en tiempo real + screenshot-stream + logs, y **abre la ventana de mirror nativo**.
- Al finalizar, existe una carpeta de corrida con `run.json`, `summary.json` y `junit.xml` validos; un paso fallido produce `step.fail` y se refleja en dashboard y en JUnit.
- El EVENT BUS emite todos los eventos del modelo y alimenta dashboard, reportes y logs simultaneamente.

---

## MVP2 — Riqueza de observabilidad y reportes

**Objetivo:** llevar la observabilidad de "screenshot-stream + ventana nativa" a **video y mirror web embebido**, y enriquecer reportes y modos de ejecucion.

### Alcance

| Entregable | Detalle |
|---|---|
| Mirror web embebido | integracion tipo **ws-scrcpy** / **ws-scrcpy-web** (multi-codec H.264/H.265/AV1 via WebCodecs) dentro del dashboard: el server Node empuja `scrcpy-server` al dispositivo y multiplexa video/control sobre **un** WebSocket. Ver [03](03-observabilidad-mirror-dashboard.md). |
| Video | grabacion de la corrida como artefacto (`videos/`), enlazado desde reportes. |
| Allure + HTML | reporteros **Allure** (`allure-results/`) y **HTML** propio, ademas de JUnit + JSON ya existentes. |
| Modo TypeScript | ejecucion de specs escritos en TS (modo avanzado); aqui aplican Mocha/Cucumber (decision de diseno: el YAML usa interprete propio, **no** Mocha/Cucumber). |
| Retries / timeouts | politica de reintentos por paso/spec y timeouts configurables en `tapflow.config.yaml`. |
| `tf inspect` | inspector del arbol de accesibilidad (resource-id / accessibility id) para descubrir selectores estables. |

### Criterio de aceptacion (MVP2)

- El dashboard muestra el **mirror web en vivo** embebido (no solo screenshots) en un dispositivo con codec soportado, con fallback automatico al screenshot-stream si WebCodecs/codec no esta disponible.
- Cada corrida produce un `video` enlazado y un reporte **Allure** y **HTML** ademas de JUnit/JSON.
- Un spec en TypeScript corre por el mismo EVENT BUS y aparece en dashboard y reportes igual que un YAML.
- `tf inspect` lista nodos con sus identificadores y permite copiar un selector listo para `selectors.yaml`.

---

## MVP3 — Apps y robustez

**Objetivo:** que TapFlow sea **agnostico de framework de app** de forma pulida (RN, Flutter, nativo) y robusto frente a flujos reales.

### Alcance

| Entregable | Detalle |
|---|---|
| Resolucion de selectores por framework | **POR PLATAFORMA**, nunca asumir `accessibility id` para ambas. RN: en iOS `testID` -> `accessibilityIdentifier`; en Android el mapeo **no es uniforme** (desde RN 0.64 `testID` -> resource-id para View/Text/Button, **pero no** para TextInput, que requiere content-desc u otra estrategia). Flutter: `Semantics.identifier` (Flutter 3.19+) -> resource-id en Android. Ver [05](05-specs-y-selectores.md) y [06](06-testability-kit.md). |
| Flutter integration-driver opcional | soporte opcional de **appium-flutter-integration-driver** (AppiumTestDistribution, sobre `integration_test`) para acceso profundo al arbol Flutter, manejo de dialogos de permisos, context switching y gestos. Preferido sobre el legacy **appium-flutter-driver** (sobre `flutter_test`/`flutter_driver`, **deprecado**). MVP sigue siendo blackbox con uiautomator2 + `Semantics.identifier`. |
| Deep links | abrir la app en un estado concreto via deep link como precondicion de spec. |
| Feature flags | activacion/desactivacion de features para variar el flujo bajo prueba. |
| Step-through en dashboard | **pausa y paso a paso** desde el dashboard: el EVENT BUS gana eventos/comandos de control para detener antes de `step.start` y avanzar manualmente. |

### Criterio de aceptacion (MVP3)

- El mismo spec corre contra una app **RN** y una **Flutter** resolviendo selectores correctamente por plataforma, incluyendo el caso TextInput de Android en RN.
- Activar el `appium-flutter-integration-driver` permite un paso que requiere acceso profundo al arbol Flutter sin romper el flujo blackbox por defecto.
- Desde el dashboard se puede pausar una corrida, inspeccionar el estado y avanzar paso a paso.
- Un spec puede arrancar con un deep link y un feature flag definidos.

---

## MVP4 — iOS via CI/cloud (diferido)

**Objetivo:** habilitar iOS **sin** depender de una maquina local, porque el usuario esta en Linux. iOS local es imposible sin macOS/Xcode/WebDriverAgent, asi que iOS se **disena** pero se ejecuta en CI/cloud.

### Alcance

| Entregable | Detalle |
|---|---|
| Profiles iOS | `ios-simulator` e `ios-real` en `tapflow.config.yaml`. |
| Driver | **xcuitest** (solo macOS) corriendo en **runners macOS** o **device farm**. |
| Firma WDA | firma de **WebDriverAgent** para dispositivo real. |
| Selectores iOS | activar la rama iOS de la resolucion por plataforma (`testID` -> `accessibilityIdentifier`; Flutter `Semantics.identifier` -> `accessibilityIdentifier`). |

Detalle completo de pipeline, runners y firma en [09 - CI/CD e iOS](09-ci-cd-e-ios.md). Esta fase es **diferida** respecto a Android por la restriccion de plataforma del usuario.

### Criterio de aceptacion (MVP4)

- Un job en un runner macOS (o device farm) ejecuta un spec con `xcuitest` contra simulador y produce el mismo set de reportes/eventos que Android.
- El mismo spec YAML corre en Android (local) e iOS (CI) sin cambios, solo cambiando el profile.

---

## MVP5 — Escala / CI-CD

**Objetivo:** correr muchas pruebas en muchos dispositivos y publicar resultados de forma continua.

### Alcance

| Entregable | Detalle |
|---|---|
| Paralelismo | varias corridas/specs en paralelo sobre varios dispositivos, multiplexando EVENT BUS por corrida. |
| Matrices de dispositivos | matriz de profiles x dispositivos en CI. |
| Device farm | integracion con farms (Android y iOS). |
| Publicacion de reportes | publicar Allure/HTML/JUnit como artefactos/pagina en el pipeline. |
| Plugins | puntos de extension (reporteros, consumidores del EVENT BUS, drivers) de terceros. |

### Criterio de aceptacion (MVP5)

- Una matriz de N dispositivos corre el suite en paralelo y agrega un reporte consolidado publicado por CI.
- Un plugin externo puede suscribirse al EVENT BUS o registrar un reportero sin tocar el core.

---

## Tabla resumen: milestone -> entregables -> aceptacion -> dependencias

| MVP | Entregables clave | Criterio de aceptacion (resumen) | Dependencias |
|---|---|---|---|
| **MVP1 — Android observable** | `init/doctor/devices/run/mirror`, Appium 3 + uiautomator2, specs YAML core, **EVENT BUS**, dashboard (screenshot-stream + pasos + logs), mirror nativo + `--watch`, logcat, JUnit + JSON | Spec corre en Android viendo el flujo en vivo; carpeta de corrida con `run.json`/`summary.json`/`junit.xml`; bus alimenta dashboard, reportes y logs | Entorno Android en Linux ([02]); equipo mobile expone identificadores estables ([06]) |
| **MVP2 — Observabilidad+reportes** | mirror web embebido (ws-scrcpy/WebCodecs), video, Allure + HTML, modo TS, retries/timeouts, `tf inspect` | Mirror web en vivo con fallback; video + Allure/HTML; spec TS por el mismo bus; `tf inspect` genera selectores | MVP1 (EVENT BUS, dashboard) |
| **MVP3 — Apps y robustez** | resolucion de selectores por framework (RN/Flutter), integration-driver opcional, deep links, feature flags, step-through | Mismo spec en RN y Flutter por plataforma; pausa/paso a paso; deep link + flags | MVP1; cooperacion del equipo mobile ([06]) |
| **MVP4 — iOS via CI/cloud** | profiles `ios-simulator`/`ios-real`, XCUITest en macOS/device farm, firma WDA, selectores iOS | Job macOS corre xcuitest con mismos reportes; mismo spec Android/iOS cambiando profile | MVP1; runners macOS/device farm; ver [09] |
| **MVP5 — Escala/CI-CD** | paralelismo, matrices, device farm, publicacion de reportes, plugins | Matriz N dispositivos en paralelo con reporte consolidado; plugin externo sin tocar el core | MVP1-MVP4; infra CI |

---

## Diagrama de secuencia y dependencias

```mermaid
graph LR
  M1["MVP1<br/>Android observable<br/>(EVENT BUS + mirror nativo + dashboard)"]
  M2["MVP2<br/>Observabilidad rica<br/>(mirror web + video + Allure/HTML + TS)"]
  M3["MVP3<br/>Apps y robustez<br/>(selectores por framework + step-through)"]
  M4["MVP4<br/>iOS via CI/cloud<br/>(xcuitest, diferido)"]
  M5["MVP5<br/>Escala / CI-CD<br/>(paralelismo + farms + plugins)"]

  M1 --> M2
  M1 --> M3
  M2 --> M5
  M3 --> M5
  M1 --> M4
  M4 --> M5
```

El EVENT BUS del MVP1 es la raiz de todo: MVP2 y MVP3 lo extienden con nuevos consumidores y eventos; MVP4 reusa el mismo modelo en otra plataforma; MVP5 lo escala a varias corridas en paralelo.

---

## Que se necesita del equipo mobile en cada fase

La automatizacion blackbox de TapFlow depende de **identificadores de accesibilidad estables**. Lo que el equipo mobile debe entregar (detalle y helpers en [06 - Testability kit](06-testability-kit.md)):

| Fase | Lo que necesita TapFlow del equipo mobile |
|---|---|
| **MVP1** | Identificadores estables en los flujos a probar: `resource-id` (nativo Android), `testID` (RN) y/o `Semantics.identifier` (Flutter 3.19+). **Anti-patron a evitar:** poner `accessibilityLabel = testID` (contamina la accesibilidad real). Por defecto solo `testID`. |
| **MVP2** | Que los identificadores sean visibles en `tf inspect` (consistencia de nombres entre build y spec). |
| **MVP3** | Cooperacion en los caveats por plataforma: en RN Android, `TextInput` no expone `testID` como resource-id, asi que el equipo debe proveer una estrategia alterna (content-desc u otra). Si se requiere acceso profundo a Flutter, instrumentar con `integration_test` para el `appium-flutter-integration-driver`. |
| **MVP4** | Verificar el mapeo iOS (`testID` / `Semantics.identifier` -> `accessibilityIdentifier`) y preparar build firmable para WDA en device real. |
| **MVP5** | Builds reproducibles y etiquetados para alimentar matrices de dispositivos en CI. |

> El helper `testProps` (RN) debe emitir **solo `testID` por defecto**; `accessibilityLabel` unicamente cuando de verdad se quiera anunciar algo a un lector de pantalla. El helper `qaKey` (Flutter) mapea a `Semantics.identifier`. Ver [06](06-testability-kit.md).

---

[Volver al indice](../README.md) | Relacionados: [03 - Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) - [06 - Testability kit](06-testability-kit.md) - [09 - CI/CD e iOS](09-ci-cd-e-ios.md)
