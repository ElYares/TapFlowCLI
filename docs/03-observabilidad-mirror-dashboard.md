# Observabilidad: live mirror y dashboard en tiempo real

*El corazon de TapFlow: ver el flujo de tu app EN VIVO mientras corre la prueba (espejo de pantalla) junto a un panel web con pasos, selectores, screenshots y logs streameados.*

[Volver al indice](../README.md) | Relacionados: [01-arquitectura.md](./01-arquitectura.md) | [02-entorno-android-linux.md](./02-entorno-android-linux.md) | [04-comandos-cli.md](./04-comandos-cli.md)

---

## 1. El objetivo del usuario (north star)

TapFlow no es solo un test runner: es un **runner observable**. El problema clasico de la automatizacion movil es que la prueba corre "a ciegas": ves un log de exito/fallo al final, pero no ves *que esta haciendo tu app* en el momento. Cuando algo falla, reproducir el estado es doloroso.

TapFlow invierte esa experiencia. Mientras la prueba corre, quieres:

1. **Ver la pantalla real** del dispositivo (fisico o emulador) en tiempo real, como si tuvieras el telefono delante.
2. **Ver el flujo de la prueba**: en que paso vas, que selector se esta resolviendo ahora mismo, que screenshot quedo de cada paso, y los logs (Appium + logcat) corriendo en vivo.

Estas dos cosas combinadas — **espejo en vivo** + **dashboard en tiempo real** — son la feature estrella del producto y la razon de ser de TapFlow. No estan escondidas al final del roadmap: son la prioridad #1.

> Nota de plataforma: todo este documento asume **Android primero sobre Linux** (ver [02-entorno-android-linux.md](./02-entorno-android-linux.md)). iOS se disena pero se difiere a CI/cloud; ver [09-ci-cd-e-ios.md](./09-ci-cd-e-ios.md).

---

## 2. Dos capacidades complementarias

TapFlow expone la observabilidad en vivo como **dos capacidades que se combinan en una sola vista**:

| Capacidad | Que es | Que responde |
|-----------|--------|--------------|
| **(A) Live mirror** | El display real del dispositivo, espejado en tiempo real (estilo scrcpy). | "Que esta mostrando mi app AHORA en pantalla?" |
| **(B) Dashboard** | Panel web con arbol de pasos, estado por paso, selector resaltado, screenshot por paso y logs streameados. | "En que paso va la prueba, contra que selector, y por que fallo?" |

El mirror te da el **estado visual continuo**; el dashboard te da el **contexto semantico de la prueba** (el "porque"). Juntos: ves el dedo virtual tocar un boton en el espejo, y al mismo tiempo el dashboard resalta el paso `tap` con su selector y marca el resultado.

```text
+----------------------------+   +-------------------------------------+
|                            |   |  Pasos          Estado   Selector   |
|     LIVE MIRROR            |   |  1 launchApp    [ok]                |
|   (pantalla del device     |   |  2 waitForVisible [ok]  ~id/login   |
|    en tiempo real)         |   |  3 type           [ok]  ~id/email   |
|                            |   |  4 tap         [run]    ~id/submit  |  <- selector resaltado
|                            |   |  ...                                |
+----------------------------+   |  [Appium] [logcat] [comandos]       |
                                 +-------------------------------------+
        (A) mirror                          (B) dashboard
```

Ambos se alimentan de la misma fuente de verdad: el **EVENT BUS** del runner (ver [01-arquitectura.md](./01-arquitectura.md)).

---

## 3. Opciones de mirror

Hay tres formas de obtener el espejo, con distinto trade-off de latencia, embebibilidad y dependencias. TapFlow soporta las tres y elige automaticamente segun el comando y el entorno.

| # | Opcion | Como funciona | Pros | Cons | Recomendacion |
|---|--------|---------------|------|------|---------------|
| 1 | **scrcpy ventana nativa local** | Ejecutar `scrcpy` directamente; abre una ventana del SO. | Lo mas simple; **baja latencia**; sin servidor extra; controles raton/teclado gratis. | **No embebible en el dashboard web**; ventana separada del navegador. | `tf mirror` (ventana suelta, debug rapido) |
| 2 | **ws-scrcpy / ws-scrcpy-web embebido** | Server Node usa `adb` para empujar el binario `scrcpy-server` al device y **multiplexa video+control sobre UN WebSocket**; el browser decodifica con **WebCodecs** (H.264/H.265/AV1). | Embebido en el dashboard; multi-codec; todo en el navegador. | Mas piezas; requiere bridge Node + adb; Android 5.0+ (API 21+) y adb debugging. | **Recomendado para el dashboard web** (`tf run --watch`) |
| 3 | **Screenshot-polling via Appium** | El runner llama `takeScreenshot` (WebdriverIO/Appium) en intervalo y empuja imagenes por WebSocket. | **Universal** (no necesita scrcpy ni adb push); funciona donde Appium funcione. | **Mayor latencia** (no es video, son frames sueltos); consume tiempo de sesion Appium. | Fallback cuando scrcpy no esta disponible |

Hechos verificados que respaldan estas opciones (junio 2026):

- El **live mirror a navegador** es viable via proyectos tipo **ws-scrcpy** (NetrisTV, prototipo original) o su sucesor moderno **ws-scrcpy-web** (multi-codec H.264/H.265/AV1 via WebCodecs). Un server Node.js usa `adb` para empujar el binario `scrcpy-server` al dispositivo y **multiplexa los sockets de video/control sobre UN WebSocket**. Requiere **Android 5.0+ (API 21+)** y adb debugging.
- Para **ventana NATIVA local** basta ejecutar `scrcpy` directamente.
- El **fallback universal sin scrcpy** es polling de screenshots de Appium (`takeScreenshot`) enviados por WebSocket.

> Estrategia de seleccion de TapFlow: `tf run --watch` intenta (2) ws-scrcpy embebido; si falta `scrcpy-server` o adb no esta disponible, degrada automaticamente a (3) screenshot-polling. `tf mirror` usa (1) ventana nativa. Ver flags en [04-comandos-cli.md](./04-comandos-cli.md).

---

## 4. Coexistencia scrcpy + Appium en el mismo dispositivo

Una preocupacion natural: si Appium ya controla el dispositivo, ¿puede scrcpy espejarlo al mismo tiempo? **Si.** Coexisten sin conflicto:

- **scrcpy solo espeja el display** (lee frames del display y, opcionalmente, inyecta input cuando tu lo pides).
- **Appium/UiAutomator2 maneja la UI** (resuelve selectores y ejecuta gestos via el driver).

No compiten por el control de la automatizacion. El espejo es un observador pasivo del display.

### Gotcha real: misma version de adb + serial explicito

El unico punto de friccion verificado:

- **Ambos (scrcpy y Appium/UiAutomator2) deben usar la MISMA version de adb.** Controla esto via la variable de entorno `ADB` (o un unico `ANDROID_HOME`) para que no haya dos `adb-server` distintos peleandose por el dispositivo.
- Cuando hay **varios dispositivos conectados**, especifica siempre el **serial** del device (`-s <serial>` en scrcpy, `appium:udid` en las caps). TapFlow propaga el serial del perfil activo a ambos lados.

```yaml
# tapflow.config.yaml (extracto) — ver referencia completa en docs/10
env:
  ANDROID_HOME: /opt/android-sdk
  ADB: /opt/android-sdk/platform-tools/adb   # una sola fuente de adb
profiles:
  android-real:
    platform: android
    udid: "RZ8N20XXXXX"        # serial; se propaga a scrcpy y a Appium
```

### Diagrama: data flow del mirror (ws-scrcpy embebido)

```mermaid
graph LR
  D[Dispositivo Android<br/>display + scrcpy-server] -->|TCP sockets<br/>video + control| B[Bridge Node<br/>ws-scrcpy]
  B -->|WebSocket multiplexado| W[Navegador<br/>WebCodecs H.264/H.265/AV1]
  subgraph Setup
    ADB[adb push scrcpy-server] --> D
  end
  B -.usa.-> ADB
```

---

## 5. Arquitectura del dashboard

El dashboard es un **servidor local (HTTP + WebSocket)** que arranca el comando `tf run --watch` (o `tf watch` para solo el panel). El flujo es:

1. El **runner** ejecuta la spec y, en cada hito, **emite eventos al EVENT BUS** interno (`run.start`, `step.start`, `step.pass`, `screenshot.captured`, `log.line`, `run.end`, etc. — ver [01-arquitectura.md](./01-arquitectura.md)).
2. Un **adaptador WebSocket** suscrito al bus reenvia esos eventos al navegador.
3. El **browser** renderiza el arbol de pasos, resalta el selector actual, muestra el ultimo screenshot y appenda lineas de log.

```mermaid
graph TD
  R[Runner / motor de pasos] -->|emite eventos| EB[Event Bus interno]
  EB --> WS[Adaptador WebSocket]
  EB --> REP[Reporteros Allure/JUnit/JSON]
  EB --> LOG[Logger pino]
  WS -->|JSON sobre ws://localhost:PORT| UI[Dashboard en navegador]
  MB[Bridge mirror ws-scrcpy] -->|video| UI
```

El mismo bus alimenta simultaneamente el dashboard, los **reporteros** (ver [07-reportes-y-artefactos.md](./07-reportes-y-artefactos.md)) y los logs. Esa unicidad de fuente garantiza que lo que ves en vivo y lo que queda en el reporte sean coherentes.

### Seguridad y puerto

- **Bind a `localhost` por defecto.** El dashboard NO se expone a la red. No se expone adb ni el bridge hacia afuera.
- Puerto configurable con `--dashboard-port` (default propuesto: `4317`, *a validar*). El mirror embebido usa su propio puerto interno gestionado por el bridge.
- Si necesitas verlo desde otra maquina, hazlo via tunel SSH explicito; TapFlow no abre `0.0.0.0` automaticamente.

---

## 6. Protocolo de eventos del dashboard (JSON)

El WebSocket emite mensajes JSON, uno por evento del bus. Cada mensaje tiene `type`, `ts` (epoch ms) y `runId`. Ejemplos reales (decision de diseno; los nombres de campo pueden afinarse, *a validar*):

```json
{ "type": "run.start", "ts": 1718900000000, "runId": "r-2026-06-20-001",
  "spec": "specs/login.yaml", "profile": "android-real",
  "device": { "udid": "RZ8N20XXXXX", "platform": "android", "apiLevel": 34 },
  "totalSteps": 5 }
```

```json
{ "type": "device.ready", "ts": 1718900001200, "runId": "r-2026-06-20-001",
  "mirror": { "mode": "ws-scrcpy", "codec": "h264", "wsUrl": "ws://localhost:4318/mirror" } }
```

```json
{ "type": "step.start", "ts": 1718900002500, "runId": "r-2026-06-20-001",
  "index": 4, "name": "tap",
  "selector": { "platform": "android", "strategy": "id", "value": "com.app:id/submit" },
  "args": {} }
```

```json
{ "type": "step.pass", "ts": 1718900002850, "runId": "r-2026-06-20-001",
  "index": 4, "name": "tap", "durationMs": 350 }
```

```json
{ "type": "step.fail", "ts": 1718900003900, "runId": "r-2026-06-20-001",
  "index": 5, "name": "assertText",
  "selector": { "platform": "android", "strategy": "id", "value": "com.app:id/welcome" },
  "error": { "message": "expected 'Hola Yared' got 'Hola'", "kind": "AssertionError" } }
```

```json
{ "type": "screenshot.captured", "ts": 1718900003100, "runId": "r-2026-06-20-001",
  "index": 4,
  "path": "reports/r-2026-06-20-001/screenshots/step-04.png",
  "encoding": "png",
  "dataUrl": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg..." }
```

```json
{ "type": "log.line", "ts": 1718900002600, "runId": "r-2026-06-20-001",
  "source": "appium", "level": "info",
  "text": "[UiAutomator2] Matched '//*[@resource-id=\"com.app:id/submit\"]'" }
```

```json
{ "type": "run.end", "ts": 1718900004000, "runId": "r-2026-06-20-001",
  "status": "failed",
  "summary": { "total": 5, "passed": 4, "failed": 1, "skipped": 0, "durationMs": 4000 },
  "artifacts": { "json": "reports/r-2026-06-20-001/run.json", "junit": "reports/r-2026-06-20-001/junit.xml" } }
```

Notas:
- `screenshot.captured` ofrece **ambos**: `path` (para reportes/persistencia) y `dataUrl` opcional (base64, para render inmediato en el navegador sin un segundo round-trip). En CI o corridas largas se puede omitir `dataUrl` para no inflar el stream.
- `log.line.source` distingue origenes: `appium`, `logcat`, `command` (trace de comandos WDIO). El dashboard los enruta a tabs distintos.

---

## 7. Mockup del dashboard

```text
+================================================================================+
|  TapFlow  ·  run r-2026-06-20-001  ·  spec: login.yaml  ·  profile: android-real |
+================================+===============================================+
|                                |  PASOS                          [4/5 running] |
|                                |  ------------------------------------------   |
|       LIVE MIRROR              |  [x] 1  launchApp        com.app              |
|   (pantalla del dispositivo    |  [x] 2  waitForVisible   ~id/login_form       |
|    en tiempo real - scrcpy     |  [x] 3  type "yared@..."  ~id/email           |
|    embebido via WebCodecs)     |  [>] 4  tap              >> ~id/submit <<      |  <- resaltado
|                                |  [ ] 5  assertText       ~id/welcome          |
|                                |                                               |
|                                |  SELECTOR ACTUAL                              |
|                                |  android · id · com.app:id/submit             |
|                                |                                               |
|       (320 x 712)              |  +------------------------------------------+ |
|                                |  | [ Appium ] [ logcat ] [ comandos ]       | |
|                                |  | 02.6 [UiAutomator2] Matched submit       | |
|                                |  | 02.8 [HTTP] POST /element/.../click 200  | |
|                                |  +------------------------------------------+ |
+================================+===============================================+
|  [ Pausar ]  [ Paso > ]  [ Re-ejecutar paso ]  [ Inspeccionar ]   *v3 (futuro) |
+================================================================================+
```

- **Panel izquierdo**: pantalla espejada en vivo.
- **Panel derecho**: arbol de pasos con estado (`[x]` ok, `[!]`/cross fallo, `[>]`/spinner en curso), selector actual resaltado, y tabs de logs (Appium / logcat / trace de comandos).
- **Footer**: controles (marcados como roadmap v3, ver abajo).

---

## 8. Controles interactivos (roadmap de la feature)

La interactividad crece por versiones. Es importante distinguir **MVP** de **futuro**:

| Version | Capacidad | Estado |
|---------|-----------|--------|
| **v1** | Stream de **screenshots** por paso + arbol de pasos + logs en vivo. Mirror via screenshot-polling como base universal. | **MVP** (parte de MVP 1, ver [08-roadmap-mvp.md](./08-roadmap-mvp.md)) |
| **v2** | **Video scrcpy embebido** (ws-scrcpy + WebCodecs) reemplaza/complementa el polling para baja latencia. | Siguiente |
| **v3** | **Step-through**: pausar la corrida, ejecutar paso a paso, re-ejecutar un paso, e inspeccionar un elemento desde el mirror. | **Futuro** |

El MVP entrega valor real sin video: ya ves pasos, selectores, screenshots y logs en vivo. El video y el step-through son mejoras incrementales sobre la misma arquitectura de event bus + WebSocket.

---

## 9. Relacion con `tf inspect` y construccion de selectores

El mirror y el dashboard se complementan con la inspeccion de elementos:

- **`tf inspect`** lanza el **Appium Inspector** apuntando a una sesion del dispositivo para explorar el arbol de accesibilidad y descubrir `resource-id` / `accessibility id` estables. El **WebdriverIO Appium service** puede lanzar el Inspector como parte del flujo.
- El **mirror ayuda a construir selectores**: ves la pantalla real, identificas visualmente el elemento, y luego usas `tf inspect` para obtener su identificador estable. En la vision v3, el boton "Inspeccionar" del dashboard cierra ese loop dentro de la misma vista.

Como TapFlow es agnostico de framework de app (React Native + Flutter + Nativo) y se basa en identificadores estables de accesibilidad, esta combinacion mirror + inspect es el flujo recomendado para autorear selectores robustos. Ver [05-specs-y-selectores.md](./05-specs-y-selectores.md) y [06-testability-kit.md](./06-testability-kit.md).

---

## 10. Rendimiento, latencia, codecs y CI

### Latencia y codecs

| Modo | Latencia tipica | Notas |
|------|-----------------|-------|
| scrcpy nativo (opcion 1) | Mas baja | Video directo del display. |
| ws-scrcpy embebido (opcion 2) | Baja | WebCodecs H.264/H.265/AV1; el codec se negocia segun soporte del navegador/device. |
| screenshot-polling (opcion 3) | Mas alta | Frames sueltos; intervalo configurable; carga la sesion Appium. |

Para el dashboard web, **ws-scrcpy con H.264** es el punto de equilibrio mas portable (mayor compatibilidad de decodificacion); H.265/AV1 reducen ancho de banda si el navegador y el device los soportan (*negociacion a validar en runtime*).

### Modo headless en CI

En CI no hay pantalla ni navegador interactivo:

- El **mirror se desactiva** (`--no-mirror`) — no tiene sentido espejar a nadie.
- El **dashboard es opcional como reporte estatico**: en vez de un panel en vivo, el event stream se persiste y se puede regenerar un HTML estatico de la corrida (los mismos eventos que alimentaban el WebSocket alimentan el reporte). Ver [07-reportes-y-artefactos.md](./07-reportes-y-artefactos.md) y [09-ci-cd-e-ios.md](./09-ci-cd-e-ios.md).

### Seguridad

- Solo **localhost**; nada de `0.0.0.0` por defecto.
- **No se expone adb** ni el bridge scrcpy hacia la red.
- Los `dataUrl` base64 viajan solo por el WebSocket local; los artefactos persistidos quedan en la carpeta de la corrida.

---

## 11. Comandos relacionados

| Comando | Que hace |
|---------|----------|
| `tf run --watch` | Corre la spec y abre el **dashboard en vivo** (con mirror embebido si esta disponible, si no degrada a screenshot-polling). |
| `tf run --no-mirror` | Corre con dashboard pero **sin espejo** (util en CI o conexiones lentas). |
| `tf mirror --profile android-real` | Abre **solo el espejo** en ventana nativa (scrcpy) para el perfil indicado; debug rapido sin correr prueba. |
| `tf watch` | Abre **solo el dashboard** y se engancha a la corrida en vivo mas reciente (sin re-lanzar la prueba). |

Las flags completas (puertos, codec, intervalo de polling, etc.) estan documentadas en [04-comandos-cli.md](./04-comandos-cli.md). La referencia de configuracion (`tapflow.config.yaml`) esta en [10-config-referencia.md](./10-config-referencia.md).

---

[Volver al indice](../README.md) | Relacionados: [01-arquitectura.md](./01-arquitectura.md) | [04-comandos-cli.md](./04-comandos-cli.md) | [07-reportes-y-artefactos.md](./07-reportes-y-artefactos.md)
