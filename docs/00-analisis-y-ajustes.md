# Analisis de la propuesta y ajustes

*Analisis critico de la propuesta original de TapFlow y los ajustes aplicados (que se mantiene, que se corrige, que se agrega, que se quita) con su justificacion tecnica.*

[Volver al indice](../README.md) · Relacionados: [01-arquitectura.md](01-arquitectura.md) · [03-observabilidad-mirror-dashboard.md](03-observabilidad-mirror-dashboard.md) · [08-roadmap-mvp.md](08-roadmap-mvp.md)

---

## 1. Proposito

Este documento es el **analisis explicito** que abre la documentacion de diseno de TapFlow. Toma la propuesta original (un test runner mobile con comandos `init/doctor/devices/run/inspect/logs`, specs YAML, selectores por plataforma y reportes por corrida) y la confronta contra los hechos verificados de junio 2026 y contra las tres decisiones firmes del usuario.

El resultado no es una negacion de la propuesta: la base es solida. El analisis hace tres cosas:

1. **Valida** lo que ya estaba bien planteado (stack, comandos, specs, artefactos).
2. **Corrige** afirmaciones tecnicas que no resisten verificacion (mapeo de `testID` en Android, drivers Flutter, baseline de Appium 3, dependencia de Mocha/Cucumber).
3. **Pivota** el producto: TapFlow deja de ser "un runner mas" para convertirse en un **RUNNER OBSERVABLE**, con el espejo en vivo (live mirror) y el dashboard en tiempo real como features estrella, al frente del roadmap y no al final.

> North Star: el usuario quiere **VER EL FLUJO de su app en vivo** mientras corre la prueba, desde su dispositivo fisico o emulador. Todo el diseno se ordena alrededor de eso.

---

## 2. Cuadro de decisiones: MANTENER / CORREGIR / AGREGAR / QUITAR

Resumen ejecutivo. Cada bloque se detalla en las secciones siguientes.

| Categoria | Item | Justificacion breve |
|---|---|---|
| **MANTENER** | Stack Node + TypeScript + Appium + WebdriverIO + zod + execa + pino | Maduro, multiplataforma, ergonomico en Linux; ningun hecho lo contradice. |
| **MANTENER** | Comandos base `init`, `doctor`, `devices`, `run`, `inspect`, `logs`, `report` | Cubren el ciclo de vida; se conservan y se les suma observabilidad. |
| **MANTENER** | Specs en YAML con pasos declarativos | Bajan la barrera de entrada; el modo TS avanzado queda como capa superior. |
| **MANTENER** | Selectores por plataforma (`selectors.yaml`) | Indispensable: el mapeo de identificadores difiere entre Android e iOS. |
| **MANTENER** | Carpeta de artefactos por corrida | Trazabilidad y reproducibilidad; encaja con el event bus. |
| **MANTENER** | `doctor` (validacion de entorno) | Critico en Linux/Android; se ajusta el alcance (ver Corregir). |
| **CORREGIR** | Baseline de Appium 3 | Fijar npm >=10 y rango Node `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0`. |
| **CORREGIR** | `testID` en Android = accessibility id | Falso para `TextInput`; la resolucion debe ser por plataforma. |
| **CORREGIR** | Helper `testProps` que iguala `accessibilityLabel = testID` | Anti-patron de accesibilidad; por defecto solo `testID`. |
| **CORREGIR** | `appium-flutter-driver` como opcion Flutter | Esta sobre `flutter_test`/`flutter_driver` deprecado; preferir el integration-driver. |
| **CORREGIR** | Runner YAML montado sobre Mocha/Cucumber | Innecesario: interprete propio sobre WebdriverIO. |
| **AGREGAR** | Capa de observabilidad (live mirror + dashboard) | Feature central y diferenciador del producto. |
| **AGREGAR** | Event bus interno | Une observabilidad, reportes y logs en una sola fuente de verdad. |
| **AGREGAR** | Comando `tf watch` / `tf mirror` y flag `--watch` en `run` | Acceso de primera clase al modo observable. |
| **AGREGAR** | Integracion scrcpy / ws-scrcpy + fallback de screenshots | Espejo a navegador y a ventana nativa. |
| **QUITAR/DIFERIR** | iOS local en Linux | Imposible sin macOS/Xcode/WebDriverAgent; se mueve a CI/cloud. |
| **QUITAR/DIFERIR** | Dependencia rigida de runners de test (Mocha/Cucumber) en el camino base | Se simplifica; quedan opcionales para el modo TS. |

---

## 3. MANTENER (lo que ya estaba bien)

### 3.1 Stack tecnologico

Se conserva integro: **Node.js + TypeScript**, CLI con **commander**, automatizacion con **Appium 3**, cliente **WebdriverIO**, validacion de config con **zod**, procesos externos con **execa**, logging con **pino**, y reportes **Allure + JUnit + HTML + JSON propio**.

Razon: es un stack maduro, idiomatico en el ecosistema mobile, y funciona de forma nativa en Linux/Arch sin dependencias propietarias. zod nos da validacion declarativa de `tapflow.config.yaml`; execa nos da control limpio de procesos externos (adb, appium, scrcpy); pino nos da logs estructurados que el event bus puede consumir.

### 3.2 Comandos base

Los comandos propuestos (`init`, `doctor`, `devices`, `run`, `inspect`, `logs`, mas `report`) describen bien el ciclo de vida de una prueba mobile. Se mantienen como nucleo de la CLI y se les agregan los comandos de observabilidad (ver seccion 5). Detalle completo en [04-comandos-cli.md](04-comandos-cli.md).

### 3.3 Specs YAML

El formato declarativo (`launchApp`, `waitForVisible`, `type`, `tap`, `assertText`, ...) baja la barrera de entrada para QA no-programador y se mantiene como modo por defecto. El modo TypeScript avanzado queda como capa superior para casos complejos. Detalle en [05-specs-y-selectores.md](05-specs-y-selectores.md).

### 3.4 Selectores por plataforma

El archivo `selectors.yaml` con `strategy`/`value` por plataforma es **mas necesario que nunca** tras la correccion del mapeo de `testID` (seccion 4.2). Se mantiene y se refuerza.

### 3.5 Artefactos por corrida

La carpeta por corrida (`run.json`, `summary.json`, `appium.log`, `device.log`, `junit.xml`, `allure-results`, `screenshots`, `videos`, `traces`) se mantiene. Encaja de forma natural con el event bus: cada `artifact.saved` apunta a un archivo dentro de esa carpeta. Detalle en [07-reportes-y-artefactos.md](07-reportes-y-artefactos.md).

### 3.6 doctor

La validacion de entorno se conserva (Node/npm/appium/drivers/`ANDROID_HOME`/`JAVA_HOME`/adb). Se ajusta su alcance: en Linux, las verificaciones de Xcode/iOS se reportan como **no aplicables** en lugar de fallar, y se agrega verificacion de **scrcpy** y de **coherencia de adb** (ver riesgos). Detalle en [02-entorno-android-linux.md](02-entorno-android-linux.md).

---

## 4. CORREGIR (con detalle y razon)

### 4.1 Baseline de Appium 3 exacto

La propuesta original no fijaba versiones. Appium 3 es GA (agosto 2025) y tiene requisitos duros que el `doctor` debe verificar:

| Requisito | Valor verificado |
|---|---|
| npm | `>= 10` |
| Node | `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` (Node 22 LTS recomendado) |
| Instalacion de drivers | `appium driver install <nombre>` (o `appium setup`) |
| Driver Android | `uiautomator2` |
| Driver iOS (solo macOS) | `xcuitest` |

Existe guia oficial de migracion 2 -> 3. **Decision:** TapFlow declara estos rangos en su `package.json` (`engines`) y `doctor` falla de forma explicita si el entorno esta fuera de rango. Detalle en [02-entorno-android-linux.md](02-entorno-android-linux.md).

### 4.2 `testID` de React Native en Android NO es accessibility id uniforme

La propuesta original asumia que `testID` se resuelve con la estrategia `accessibility id` de Appium en ambas plataformas. **Esto es incorrecto en Android.**

| Plataforma | Mapeo de `testID` | Estrategia Appium |
|---|---|---|
| iOS | `accessibilityIdentifier` | `accessibility id` (funciona uniforme) |
| Android (RN >= 0.64) | `resource-id` para `View`/`Text`/`Button` | `id` / `resource-id` |
| Android — `TextInput` (y otros) | **NO** se expone como `resource-id` | Requiere `content-desc` u otra estrategia |

Consecuencia de diseno: **la resolucion de selectores debe ser por plataforma y nunca asumir `accessibility id` para ambas**. El caso `TextInput` es el ejemplo canonico que rompe la suposicion. Por eso `selectors.yaml` declara estrategia y valor por plataforma de forma obligatoria. Detalle en [05-specs-y-selectores.md](05-specs-y-selectores.md) y [06-testability-kit.md](06-testability-kit.md).

### 4.3 `testID` != `accessibilityLabel`: el `testProps` original es un anti-patron

En React Native `testID` y `accessibilityLabel` son propiedades **separadas**: `testID` es para automatizacion, `accessibilityLabel` es para lectores de pantalla. El helper `testProps` de la propuesta original tendia a igualar ambas (`accessibilityLabel = testID`), lo cual **contamina la accesibilidad real**: un lector de pantalla anunciaria identificadores tecnicos en vez de texto util.

**Correccion (decision de diseno):** el helper `testProps` por defecto emite **solo `testID`**. `accessibilityLabel` se setea unicamente cuando de verdad quieras anunciar algo a un lector de pantalla, de forma explicita y consciente.

```ts
// Anti-patron (propuesta original): contamina accesibilidad
const testProps = (id: string) => ({
  testID: id,
  accessibilityLabel: id, // NO: anuncia un id tecnico al lector de pantalla
});

// Correccion: por defecto solo testID
const testProps = (id: string) => ({ testID: id });

// accessibilityLabel solo cuando hay algo real que anunciar
<Pressable {...testProps('login.submit')} accessibilityLabel="Iniciar sesion" />
```

Detalle del kit en [06-testability-kit.md](06-testability-kit.md).

### 4.4 Driver Flutter: el legacy esta sobre SDK deprecado

| Opcion | Base | Estado | Capacidades |
|---|---|---|---|
| `appium-flutter-driver` (org appium) | `flutter_test` / `flutter_driver` SDK | **Deprecado** (la base) | Acceso al arbol Flutter, pero a futuro fragil |
| `appium-flutter-integration-driver` (AppiumTestDistribution) | `integration_test` | A futuro | Dialogos de permisos, context switching, gestos |

**Recomendacion (decision):**

1. **MVP blackbox** con **UiAutomator2 + `Semantics.identifier`** (disponible desde Flutter 3.19, mapea a `resource-id` en Android, a `accessibilityIdentifier` en iOS y a `flt-semantics-identifier` en web). Esto permite testear builds **release** sin acceso al codigo.
2. Si se necesita **acceso profundo** al arbol Flutter, preferir `appium-flutter-integration-driver` sobre el legacy.

Detalle en [05-specs-y-selectores.md](05-specs-y-selectores.md).

### 4.5 El runner YAML NO necesita Mocha/Cucumber

**Decision de diseno (no es hecho externo):** para los specs YAML se construye un **interprete de pasos propio** sobre WebdriverIO. Mocha/Cucumber aplican **solo** al modo TypeScript avanzado. Los reporteros (Allure/JUnit/JSON) se emiten **directamente** desde el motor a partir del event bus, sin acoplarse a un framework de testing.

Razon: acoplar el camino base a Mocha/Cucumber agrega peso, oculta el control del ciclo de vida (necesario para el dashboard en vivo) y complica la emision directa de eventos. Detalle en [01-arquitectura.md](01-arquitectura.md).

---

## 5. AGREGAR (el pivote): capa de observabilidad

Este es el cambio mas importante respecto a la propuesta original, donde la observabilidad estaba ausente o relegada. **TapFlow es un RUNNER OBSERVABLE.** Detalle completo en [03-observabilidad-mirror-dashboard.md](03-observabilidad-mirror-dashboard.md).

### 5.1 Event bus interno

El runner emite eventos a un **event bus interno** que alimenta simultaneamente al dashboard, a los reporteros y a los logs. Es la pieza que une observabilidad y reportes.

| Evento | Significado |
|---|---|
| `run.start` | Inicia una corrida |
| `device.ready` | Dispositivo/emulador listo |
| `app.launch` | App bajo prueba lanzada |
| `step.start` / `step.pass` / `step.fail` | Ciclo de vida de cada paso |
| `screenshot.captured` | Captura disponible |
| `log.line` | Linea de log (app/appium/device) |
| `artifact.saved` | Artefacto persistido en la carpeta de corrida |
| `run.end` | Fin de corrida con resumen |

```mermaid
graph TD
  R[Runner / interprete de pasos] -->|emite| B[Event Bus interno]
  B --> D[Dashboard en tiempo real - WebSocket]
  B --> P[Reporteros - Allure / JUnit / JSON]
  B --> L[Logs - pino]
```

### 5.2 Live mirror (espejo en vivo)

Dos modos, con un fallback universal:

| Modo | Mecanismo | Requisitos |
|---|---|---|
| Navegador (dashboard) | `ws-scrcpy` / `ws-scrcpy-web`: server Node empuja `scrcpy-server` al dispositivo via adb y multiplexa video/control sobre **un** WebSocket | Android 5.0+ (API 21+), adb debugging |
| Ventana nativa local | Ejecutar `scrcpy` directamente | scrcpy instalado |
| Fallback universal | Polling de `takeScreenshot` de Appium enviado por WebSocket | Solo Appium (sin scrcpy) |

`ws-scrcpy-web` soporta multi-codec (H.264/H.265/AV1) via WebCodecs. scrcpy y Appium/UiAutomator2 **coexisten** en el mismo dispositivo (scrcpy solo espeja el display; Appium maneja la UI). El gotcha critico (misma version de adb) se trata en riesgos.

### 5.3 Dashboard en tiempo real

Panel web que consume el event bus por WebSocket y muestra pasos, screenshots y logs streameados, junto al espejo en vivo. Es la cara visible del North Star.

### 5.4 Comandos y flags nuevos

- `tf watch` / `tf mirror`: abre el espejo en vivo (y opcionalmente el dashboard) de un dispositivo, con o sin corrida activa.
- `tf run --watch`: ejecuta una corrida con dashboard y mirror activos en vivo.

Detalle de superficie de CLI en [04-comandos-cli.md](04-comandos-cli.md).

---

## 6. QUITAR / DIFERIR

### 6.1 iOS local en Linux: imposible

iOS local es **imposible sin macOS/Xcode/WebDriverAgent**. En Linux/Arch no hay forma de firmar y desplegar WebDriverAgent ni de levantar simuladores. **Decision:** iOS se **disena** (selectores, driver `xcuitest`, mapeos `accessibilityIdentifier`) pero se **difiere** a CI/cloud (runners macOS o device farm). Detalle en [09-ci-cd-e-ios.md](09-ci-cd-e-ios.md).

### 6.2 Simplificar la dependencia de runners de test

El camino base (specs YAML) deja de depender de Mocha/Cucumber (ver 4.5). Estos quedan **opcionales**, exclusivos del modo TypeScript avanzado. Esto reduce dependencias y devuelve al motor el control del ciclo de vida que el dashboard necesita.

---

## 7. Realidad de plataforma: Linux implica Android-first

El entorno de desarrollo es **Linux (Arch)**. Esto no es un detalle: determina el orden de construccion.

```mermaid
graph TD
  L[Entorno: Linux / Arch] --> A[Android: adb + UiAutomator2 + scrcpy nativos]
  L --> X[iOS local: imposible - falta macOS/Xcode/WDA]
  A --> MVP[MVP Android-first observable]
  X --> CI[iOS diferido a CI/cloud]
```

- **Android** tiene todo lo necesario en Linux: adb, driver UiAutomator2, scrcpy. Es el camino de menor friccion y donde vive el North Star (mirror + dashboard).
- **iOS** se disena en paralelo (para que selectores y config no tengan que reescribirse) pero su ejecucion se mueve a CI/cloud. Ver [09-ci-cd-e-ios.md](09-ci-cd-e-ios.md).

---

## 8. Pivote de producto: de runner a RUNNER OBSERVABLE

La propuesta original era, en esencia, un test runner mas con buenos reportes. El diferenciador real surge de la pregunta del usuario: *"quiero VER el flujo de mi app en vivo mientras corre la prueba."*

| Dimension | Runner clasico | TapFlow (runner observable) |
|---|---|---|
| Feedback | Post-mortem (reporte al final) | En vivo (mirror + dashboard durante la corrida) |
| Debugging de flakiness | Revisar logs y screenshots despues | Ver el momento exacto del fallo en pantalla |
| Pieza central | El motor de pasos | El **event bus** que alimenta vivo + reportes |
| Posicion en roadmap | Reportes al final | Observabilidad **al frente** |

Por eso la observabilidad **sube de prioridad**: no es un extra, es la tesis. El event bus es lo que hace que esto sea barato (una sola fuente alimenta mirror, dashboard, reportes y logs). Justificacion ampliada en [03-observabilidad-mirror-dashboard.md](03-observabilidad-mirror-dashboard.md) y orden en [08-roadmap-mvp.md](08-roadmap-mvp.md).

---

## 9. Riesgos y mitigaciones

| Riesgo | Impacto | Mitigacion |
|---|---|---|
| Flakiness de selectores | Pruebas inestables | Exigir identificadores estables por plataforma (`selectors.yaml`); testability kit; `waitForVisible` con timeouts explicitos; reintentos acotados |
| Version de adb compartida entre scrcpy y Appium | Conflictos de conexion al dispositivo | Forzar **una sola** version de adb via variable `ADB` o un unico `ANDROID_HOME`; `doctor` verifica coherencia; especificar **serial** cuando hay varios dispositivos |
| Latencia del mirror | Experiencia en vivo pobre | Preferir `ws-scrcpy-web` (multi-codec via WebCodecs); fallback de screenshots solo cuando scrcpy no este disponible; ajustar bitrate/resolucion |
| Builds release sin identificadores | Selectores no resuelven en blackbox | RN: `testID` por plataforma; Flutter: `Semantics.identifier` (>=3.19); validar presencia de ids en CI antes de correr |
| Futura firma de WebDriverAgent para iOS | Bloqueo en cloud/CI | Diferir iOS a runners macOS / device farm con WDA pre-firmado; documentar el flujo en [09-ci-cd-e-ios.md](09-ci-cd-e-ios.md) **(a validar el proveedor de device farm)** |

---

## 10. Decisiones tomadas (resumen)

Tres decisiones firmes del usuario ordenan todo el diseno:

1. **Observabilidad en vivo es la prioridad #1**: live mirror (estilo scrcpy) + dashboard en tiempo real, al frente del producto.
2. **Android-first sobre Linux/Arch**: iOS se disena pero se difiere a CI/cloud (imposible local sin macOS).
3. **Apps objetivo: React Native + Flutter + Nativo**, con enfoque **agnostico** basado en identificadores estables de accesibilidad (accessibility id / resource-id), sin casarse con ningun framework de app.

---

## 11. Cierre: secuencia recomendada de construccion

El orden se deriva del pivote (observabilidad primero) y de la realidad de plataforma (Android primero):

1. Base Android observable: `doctor` + `devices` + event bus + `tf watch`/`run --watch` con mirror y dashboard.
2. Interprete de specs YAML + selectores por plataforma + reporteros desde el event bus.
3. Testability kit (RN `testProps` corregido, Flutter `Semantics.identifier`).
4. iOS diferido a CI/cloud.

El detalle de MVPs y fases esta en [08-roadmap-mvp.md](08-roadmap-mvp.md). La arquitectura que sostiene este orden esta en [01-arquitectura.md](01-arquitectura.md).
