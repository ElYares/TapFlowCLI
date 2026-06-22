# Estado de implementación

*Documento vivo: refleja qué está construido del código de TapFlow, cómo se mapea a los docs de diseño, y cómo correrlo. Se actualiza con cada incremento.*

[Volver al índice](../README.md) | Relacionados: [Arquitectura](01-arquitectura.md) · [Roadmap MVP](08-roadmap-mvp.md) · [Comandos CLI](04-comandos-cli.md)

---

## Resumen por incrementos

La construcción del **MVP1 — Android observable** se divide en incrementos verificables:

| Inc | Nombre | Estado | Entregable |
|---|---|---|---|
| 0 | Andamiaje | ✅ completo | CLI con los 10 comandos, build, tests, `engines`. |
| 1 | Entorno | ✅ completo | `init`/`doctor`/`devices`, config zod, event bus, logger. |
| 2 | Motor (headless) | ✅ completo · **validado on-device** | `run --headless`: specs YAML → WebdriverIO/Appium, reportes JSON+JUnit, logcat, artefactos. |
| 3 | Observabilidad | ⏳ pendiente | `mirror`/`watch` + `run --watch`: live mirror (scrcpy) + dashboard. |

> Lo que aún **no** está: live mirror, dashboard web, modo TS avanzado, Allure/HTML, video, retries avanzados, `inspect`/`logs`/`report`/`clean` (stubs), iOS.

---

## Stack de construcción

| Pieza | Elección |
|---|---|
| Lenguaje | TypeScript (ESM, `strict`, `noUncheckedIndexedAccess`) |
| Build | tsup (esbuild) → `dist/index.js` con shebang |
| Tests | vitest (lógica pura: config, selectores, specs, versiones) |
| CLI | commander |
| Runtime mobile | webdriverio v9 + Appium 3 (driver uiautomator2) |
| Config/validación | zod · yaml |
| Procesos externos | execa (adb, appium, logcat) |
| Logging | pino + pino-pretty |

Scripts: `npm run build`, `npm test`, `npm run typecheck`, `npm run dev` (watch).

---

## Mapa de módulos → docs

```text
src/
├── index.ts                      # entrypoint del binario (exit codes 0/1/2)
├── cli/
│   ├── index.ts                  # commander: registra los 10 comandos        → docs/04
│   ├── format.ts                 # helpers de salida (iconos de estado)
│   └── commands/                 # init/doctor/devices/run reales; resto stubs → docs/04
├── core/
│   ├── event-bus.ts              # EventBus tipado (catálogo de eventos)       → docs/01 §EVENT BUS
│   ├── logger.ts                 # pino (TTY pretty / JSON en CI)              → docs/01
│   ├── config/
│   │   ├── schema.ts             # zod de tapflow.config.yaml                  → docs/10
│   │   └── config-loader.ts      # carga, herencia `extends`, ciclos, overrides→ docs/10 §4-6
│   ├── spec/
│   │   ├── schema.ts             # acciones MVP + params (zod)                 → docs/05 §3
│   │   └── spec-loader.ts        # parse + normalización de pasos              → docs/05 §2
│   ├── android/adb.ts            # resuelve un solo adb + parse `devices -l`   → docs/02 §4
│   ├── device-detector.ts        # adb + AVDs (emulator -list-avds)            → docs/04 `devices`
│   ├── version.ts                # rangos Node/npm/Appium                      → docs/02 §1
│   ├── doctor.ts                 # checklist de entorno                        → docs/02 §7
│   ├── scaffold.ts               # plantillas de `tf init` por framework       → docs/04 `init`
│   ├── appium-server.ts          # lifecycle Appium vía execa + readiness      → docs/01 §Lifecycle
│   ├── artifact-manager.ts       # carpeta de corrida + screenshots            → docs/07 §2
│   ├── step-handlers.ts          # cada acción → llamadas WebdriverIO          → docs/05 §3
│   └── runner.ts                 # orquesta la corrida y emite al bus          → docs/01 §Flujo
├── drivers/android/uiautomator2.ts  # capabilities W3C del driver             → docs/01, docs/02
├── selectors/
│   ├── selector-map.ts           # carga selectors.yaml (zod)                  → docs/05 §5
│   └── selector-resolver.ts      # resolución por plataforma + auto-resolución → docs/05 §6-7
├── logs/adb-logcat.ts            # captura logcat → log.line + device.log      → docs/07 §8
└── reporters/
    ├── run-model.ts              # construye run.json desde el bus (RunRecorder)→ docs/07 §4
    ├── json.ts                   # run.json + summary.json                     → docs/07 §3-4
    └── junit.ts                  # junit.xml (testcase por step)               → docs/07 §5
```

---

## Cómo correr lo que ya existe

```bash
# 1. Build
npm install
npm run build

# 2. En un proyecto (o /tmp): andamiaje + diagnóstico
node /ruta/a/TapFlowCLI/dist/index.js init --framework react-native
node .../dist/index.js doctor          # valida tu entorno Android/Linux
node .../dist/index.js devices         # lista dispositivos/emuladores

# 3. Correr un spec headless (requiere device/emulador + APK)
node .../dist/index.js run --headless --profile android-emulator
# -> genera reports/<fecha>_tapflow_<profile>_<spec>/ con run.json, summary.json, junit.xml
```

### Acciones de spec soportadas (Inc 2)

`launchApp`, `terminateApp`, `waitForVisible`, `waitForGone`, `wait`, `tap`, `type`, `clearText`,
`back`, `hideKeyboard`, `assertVisible`, `assertNotVisible`, `assertText`, `screenshot`.

### Selectores

Resolución **por plataforma** desde `selectors.yaml` (`android`/`ios`/`shared`), con **auto-resolución**
por framework cuando no hay entrada: RN/Flutter/native en Android intentan `id` (resource-id) y luego
`accessibility id` (cubre el CAVEAT de RN TextInput); iOS usa `accessibility id`. Se traduce al selector
directo de WebdriverIO `strategy:value`.

### Artefactos por corrida

`run.json` (detalle evento-a-evento), `summary.json` (plano para CI), `junit.xml`, `appium.log`,
`device.log` (logcat) y `screenshots/` según política (`on-fail` por defecto). Exit codes:
`0` ok · `1` fallos de prueba · `2` error de entorno/config.

### Validación on-device (2026-06-22)

El motor se validó contra una app real **React Native / Expo** (Taskly) en un dispositivo físico
Android (Samsung SM-A326U). Appium instaló el APK automáticamente vía la capability `appium:app` y
ejecutó dos specs en verde:

- **smoke** — `launchApp` + `wait` + `screenshot` (5 pasos): confirma sesión + captura + reportes.
- **navegar** — `waitForVisible` + `assertVisible` + `tap` + `screenshot` (6 pasos): confirma
  resolución de selectores (override `-android uiautomator` por texto) e interacción/navegación real.

Ambas produjeron la carpeta de corrida completa con screenshots que muestran el flujo real de la app.

---

## Pendiente para cerrar el MVP1 (Inc 3)

- `observability/mirror.ts`: live mirror nativo (`scrcpy`) + fallback screenshot-stream.
- `observability/dashboard-server.ts` + `web/`: dashboard WebSocket en tiempo real.
- Comandos `tf mirror`, `tf watch` y flag `--watch` en `run`.

Criterio de aceptación del MVP1 en [Roadmap MVP](08-roadmap-mvp.md#criterio-de-aceptacion-mvp1).

---

[Volver al índice](../README.md) | Relacionados: [Arquitectura](01-arquitectura.md) · [Roadmap MVP](08-roadmap-mvp.md) · [Comandos CLI](04-comandos-cli.md)
