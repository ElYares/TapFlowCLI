# TapFlow — CLI observable de testing móvil

*Mira el flujo de tu app EN VIVO mientras la pruebas: Android (físico o emulador), specs legibles en YAML, espejo en tiempo real y dashboard streameado.*

Volver al índice: estás en él · Relacionados: [Análisis y ajustes](docs/00-analisis-y-ajustes.md) · [Arquitectura](docs/01-arquitectura.md) · [Observabilidad: mirror y dashboard](docs/03-observabilidad-mirror-dashboard.md)

---

## Qué es TapFlow

TapFlow es un **runner observable de testing móvil**. Ejecuta tus pruebas E2E sobre Android usando Appium 3, pero su tesis (north star) no es "correr tests": es dejarte **VER EL FLUJO de tu app en vivo** mientras la prueba avanza, desde tu dispositivo físico o tu emulador.

Binario CLI: `tapflow` (alias `tf`). Paquete npm: `tapflow`. Config: `tapflow.config.yaml`. Variables de entorno con prefijo `TAPFLOW_`.

### Qué problema resuelve

Automatizar móvil con Appium/WebdriverIO crudo funciona, pero la experiencia es **a ciegas**: lanzas la suite, esperas, y solo al final revisas un reporte estático para reconstruir qué pasó. Cuando un paso falla en el dispositivo, no ves *qué* veía la app en ese instante sin instrumentar capturas a mano. TapFlow elimina ese hueco.

### Por qué OBSERVABLE (diferenciador vs Appium/WDIO crudo)

| Appium / WDIO crudo | TapFlow |
|---|---|
| Corres y esperas; feedback al final | **Espejo en vivo** de la pantalla mientras corre |
| Reconstruyes el flujo desde logs | **Dashboard en tiempo real**: pasos, screenshots y logs streameados |
| Capturas manuales para depurar | Screenshots automáticos en cada `step.pass` / `step.fail` |
| Logs dispersos (Appium, device, runner) | **Event bus** unificado que alimenta dashboard, reportes y logs |
| Selectores y boilerplate por framework | Specs YAML legibles + resolución de selectores **por plataforma** |

Las dos features estrella están **al frente del producto**, no al final del roadmap:

1. **Espejo en vivo (live mirror)** — estilo `scrcpy`, embebido en el navegador.
2. **Dashboard en tiempo real** — panel web con árbol de pasos, screenshots y logs streameados.

Ambas se alimentan del mismo **event bus** interno (ver [Arquitectura](docs/01-arquitectura.md) y [Modelo de eventos](docs/03-observabilidad-mirror-dashboard.md)).

## Estado del proyecto

- **Android primero, en Linux (Arch).** Es la plataforma de desarrollo y la prioridad de soporte.
- **iOS se diseña pero se difiere.** iOS local es imposible sin macOS/Xcode/WebDriverAgent; irá a CI/cloud (runners macOS o device farm) más adelante. Ver [CI/CD e iOS](docs/09-ci-cd-e-ios.md).
- **Apps objetivo: React Native + Flutter + Nativo.** Enfoque agnóstico basado en identificadores estables de accesibilidad; no nos casamos con ningún framework de app.
- **Observabilidad en vivo es la prioridad #1.**

> **Estado de implementación (en curso).** El código ya arrancó siguiendo estos documentos. Resumen rápido:
> - ✅ **Andamiaje** — CLI `tapflow`/`tf` (commander), build tsup, tests vitest, `engines` de Node/npm.
> - ✅ **Entorno** — `tf init`, `tf doctor`, `tf devices` funcionales; config `tapflow.config.yaml` validada con zod (herencia de profiles); event bus tipado; logger pino.
> - ✅ **Motor (headless)** — `tf run --headless`: intérprete de specs YAML sobre WebdriverIO + Appium 3/UiAutomator2, resolución de selectores por plataforma, reportes JSON propio + JUnit, captura de `adb logcat`, carpeta de corrida por artefactos.
> - ⏳ **Observabilidad** — `tf mirror`/`tf watch` y `tf run --watch` (live mirror + dashboard) en construcción.
>
> Detalle, mapeo a docs y cómo correrlo: [Estado de implementación](docs/11-estado-implementacion.md).

## Feature estrella: dashboard + espejo en vivo

Al correr con `--watch`, TapFlow abre un panel web: a la **izquierda** la pantalla espejada del dispositivo en vivo; a la **derecha** el árbol de pasos y los logs streameados.

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ TapFlow  ●live   run 2026-06-20_14-32  ·  android-emulator  ·  login.yaml  │
├────────────────────────────────┬───────────────────────────────────────────┤
│        LIVE MIRROR             │  STEPS                            00:07.4  │
│  ┌──────────────────────────┐  │  ✔ launchApp com.acme.app        0.9s     │
│  │  ╭────────────────────╮  │  │  ✔ waitForVisible #login_user    1.2s     │
│  │  │   Acme  ▸ Login    │  │  │  ✔ type #login_user "qa@acme"    0.4s     │
│  │  │                    │  │  │  ✔ type #login_pass "••••••"     0.4s     │
│  │  │  user [qa@acme   ] │  │  │  ▶ tap  #login_submit            ...       │
│  │  │  pass [••••••    ] │  │  │  ◦ assertText #welcome "Hola"             │
│  │  │                    │  │  ├───────────────────────────────────────────┤
│  │  │   [   Entrar    ]  │  │  │  LOGS                          ⤓ stream   │
│  │  │                    │  │  │  14:32:07 app.launch   com.acme.app       │
│  │  ╰────────────────────╯  │  │  14:32:08 step.pass    waitForVisible     │
│  └──────────────────────────┘  │  14:32:09 screenshot   step-04.png  ↗     │
│  emulator-5554 · 1080x2280     │  14:32:10 step.start   tap #login_submit  │
└────────────────────────────────┴───────────────────────────────────────────┘
```

El espejo usa un server Node.js que empuja `scrcpy-server` al dispositivo vía `adb` y multiplexa video + control sobre **un** WebSocket (estilo `ws-scrcpy` / `ws-scrcpy-web`). Si `scrcpy` no está disponible, hay un **fallback universal**: polling de `takeScreenshot` de Appium enviado por WebSocket. Detalles y trade-offs en [Observabilidad](docs/03-observabilidad-mirror-dashboard.md).

> `scrcpy` y Appium/UiAutomator2 **coexisten** en el mismo dispositivo: `scrcpy` solo espeja el display, Appium maneja la UI. Gotcha real: ambos deben usar la **misma versión de adb** (controla vía la variable `ADB` o un único `ANDROID_HOME`) y especificar el serial cuando hay varios dispositivos conectados.

## Requisitos rápidos

| Requisito | Versión / detalle |
|---|---|
| Node.js | `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` (Node 22 LTS recomendado) |
| npm | `>=10` |
| Appium | 3 (GA). Instalado global o por proyecto |
| Driver Android | `uiautomator2` (`appium driver install uiautomator2`) |
| Android SDK | `adb` en el `PATH`, `ANDROID_HOME` definido |
| JDK | `JAVA_HOME` definido (requerido por Appium/UiAutomator2) |
| scrcpy | para el espejo en vivo nativo y para el server tipo ws-scrcpy |

`tf doctor` valida todo esto por ti. Setup detallado en [Entorno Android en Linux](docs/02-entorno-android-linux.md).

## Quickstart

Instala el CLI (global o como dependencia de proyecto):

```bash
# global
npm install -g tapflow

# o por proyecto
npm install -D tapflow
```

Prepara Appium 3 y el driver de Android (una sola vez):

```bash
npm install -g appium
appium driver install uiautomator2
# alternativa guiada:
appium setup
```

Inicializa tu proyecto y verifica el entorno:

```bash
tf init                 # crea tapflow.config.yaml, specs/ y selectors.yaml de ejemplo
tf doctor               # valida Node/npm/appium/drivers/ANDROID_HOME/JAVA_HOME/adb/scrcpy
tf devices              # lista emuladores y dispositivos físicos detectados
```

Corre una spec **con observabilidad en vivo** (abre dashboard + espejo):

```bash
tf run --profile android-emulator --spec specs/login.yaml --watch
```

`--watch` levanta el dashboard y el espejo; sin él, `tf run` corre en modo headless y solo emite reportes. Más patrones en [Comandos CLI](docs/04-comandos-cli.md).

## Comandos

| Comando | Qué hace |
|---|---|
| `tf init` | Genera `tapflow.config.yaml`, `specs/` y `selectors.yaml` de ejemplo |
| `tf doctor` | Valida Node/npm/Appium/drivers/`ANDROID_HOME`/`JAVA_HOME`/adb/scrcpy |
| `tf devices` | Lista emuladores y dispositivos físicos disponibles |
| `tf run` | Ejecuta una o varias specs contra un profile (con `--watch` para observabilidad) |
| `tf watch` | Abre el dashboard en tiempo real (puede adjuntarse a una corrida) |
| `tf mirror` | Abre solo el espejo en vivo del dispositivo (sin correr specs) |
| `tf inspect` | Explora el árbol de accesibilidad para descubrir selectores estables |
| `tf logs` | Stream de logs unificados (runner, Appium, device) |
| `tf report` | Genera/abre reportes (Allure/JUnit/HTML/JSON) de una corrida |
| `tf clean` | Limpia/rota las carpetas de corridas en `reports/` (`--all`, `--keep N`) |

## Soporte de apps

| Framework | Identificador estable que usa |
|---|---|
| **React Native** | `testID` — mapeo **por plataforma** (iOS: `accessibilityIdentifier`; Android: `resource-id` salvo `TextInput` y otros) |
| **Flutter** | `Semantics.identifier` (Flutter 3.19+) → `resource-id` en Android |
| **Nativo (Android)** | `resource-id` / `accessibility id` directos |

> Importante (RN): `testID` y `accessibilityLabel` son propiedades **separadas**. `testID` es para automatización; `accessibilityLabel` es para lectores de pantalla. **Anti-patrón:** poner `accessibilityLabel = testID`. La resolución de selectores en TapFlow es **por plataforma** y nunca asume `accessibility id` para ambas. Ver [Specs y selectores](docs/05-specs-y-selectores.md) y [Testability Kit](docs/06-testability-kit.md).

## Roadmap resumido

- **MVP1 — Android + observabilidad:** runner sobre UiAutomator2, specs YAML, event bus, **espejo en vivo + dashboard**, reportes. (Prioridad #1.)
- **MVP2/3 — iOS:** diseño listo; ejecución diferida a CI/cloud con runners macOS / device farm (iOS sim, luego iOS real).
- **MVP4 — Testability Kit:** helpers y guías para RN/Flutter/Nativo (selectores estables, sin contaminar accesibilidad).

Detalle completo en [Roadmap MVP](docs/08-roadmap-mvp.md) e [CI/CD e iOS](docs/09-ci-cd-e-ios.md).

## Índice de documentación

| Documento | Descripción |
|---|---|
| [docs/00-analisis-y-ajustes.md](docs/00-analisis-y-ajustes.md) | Análisis de la propuesta original y los ajustes/correcciones aplicados |
| [docs/01-arquitectura.md](docs/01-arquitectura.md) | Arquitectura del runner, event bus y cómo se conectan las piezas |
| [docs/02-entorno-android-linux.md](docs/02-entorno-android-linux.md) | Setup de Android en Linux (Arch): SDK, adb, JDK, Appium, scrcpy |
| [docs/03-observabilidad-mirror-dashboard.md](docs/03-observabilidad-mirror-dashboard.md) | Espejo en vivo, dashboard en tiempo real y modelo de eventos |
| [docs/04-comandos-cli.md](docs/04-comandos-cli.md) | Referencia de comandos y flags del CLI `tapflow`/`tf` |
| [docs/05-specs-y-selectores.md](docs/05-specs-y-selectores.md) | Specs YAML, intérprete de pasos y resolución de selectores por plataforma |
| [docs/06-testability-kit.md](docs/06-testability-kit.md) | Testability Kit para RN/Flutter/Nativo (identificadores estables) |
| [docs/07-reportes-y-artefactos.md](docs/07-reportes-y-artefactos.md) | Reportes (Allure/JUnit/HTML/JSON) y estructura de artefactos por corrida |
| [docs/08-roadmap-mvp.md](docs/08-roadmap-mvp.md) | Roadmap por MVPs y criterios de avance |
| [docs/09-ci-cd-e-ios.md](docs/09-ci-cd-e-ios.md) | Estrategia de CI/CD y ejecución de iOS en cloud/device farm |
| [docs/10-config-referencia.md](docs/10-config-referencia.md) | Referencia completa de `tapflow.config.yaml` y variables `TAPFLOW_` |
| [docs/11-estado-implementacion.md](docs/11-estado-implementacion.md) | Estado vivo de la implementación: qué módulos existen, mapeo a docs y cómo correrlo |

---

*TapFlow es Android-first en Linux y observable por diseño. Empieza por [Análisis y ajustes](docs/00-analisis-y-ajustes.md) o ve directo a la [Arquitectura](docs/01-arquitectura.md).*
