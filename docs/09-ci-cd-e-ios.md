# CI/CD e iOS (diferido)

_Como TapFlow corre en cualquier runner que tenga el entorno de Android (lo accionable hoy) y por que iOS se disena ahora pero se ejecuta despues, en CI/cloud con macOS._

[Volver al indice](../README.md) | Relacionados: [04 - Comandos CLI](04-comandos-cli.md) - [07 - Reportes y artefactos](07-reportes-y-artefactos.md) - [02 - Entorno Android en Linux](02-entorno-android-linux.md)

---

## 1. Por que iOS no corre local en Linux

Esto es un **hecho**, no una decision de TapFlow: la automatizacion iOS via Appium usa el driver **XCUITest**, que a su vez compila y ejecuta **WebDriverAgent (WDA)** sobre el simulador o el dispositivo. WDA es un proyecto Xcode que se firma y arranca con `xcodebuild`. En cadena:

- **XCUITest** (el framework de Apple) solo existe dentro de **Xcode**.
- **Xcode** solo corre en **macOS**.
- **WebDriverAgent** necesita `xcodebuild` (y, para device real, una identidad de firma) para construirse y lanzarse.

No hay forma soportada de levantar este stack en Linux. Por eso, en una maquina Arch Linux como la de desarrollo (ver [02 - Entorno Android en Linux](02-entorno-android-linux.md)), Android es **100% local** y iOS simplemente **no tiene runtime**.

```mermaid
graph TD
  TF[TapFlow runner] --> AND[Android: uiautomator2]
  TF --> IOS[iOS: xcuitest]
  AND --> ADB[adb + emulador/device] --> LINUX[Linux local: OK]
  IOS --> WDA[WebDriverAgent] --> XCODE[xcodebuild] --> MAC[macOS + Xcode: requerido]
  XCODE -.no existe.-> LINUX2[Linux local: imposible]
```

### Decision: disenar ahora, ejecutar despues

TapFlow es **agnostico de plataforma por diseno** (selectores por plataforma, profiles, EVENT BUS comun). Por eso iOS se **disena completo desde hoy** —profiles, capabilities, mapeo de selectores ([05 - Specs y selectores](05-specs-y-selectores.md))— pero su **ejecucion se difiere** a un entorno con macOS: runner de CI o device farm. No bloquea el MVP1 Android (ver [08 - Roadmap y MVPs](08-roadmap-mvp.md)); cuando exista un runner macOS, el mismo spec corre sin reescritura.

> Regla practica: cualquier cosa especifica de iOS en este proyecto va marcada y aislada en profiles `ios.*`. Nada en el motor de Android depende de iOS, y viceversa.

---

## 2. Opciones para iOS sin Mac propio

Hay dos caminos realistas para correr iOS sin comprar un Mac de escritorio:

1. **Runners macOS en CI** — GitHub Actions ofrece imagenes `macos-*` con Xcode preinstalado; arrancas un simulador y corres TapFlow alli.
2. **Device farm en la nube** — BrowserStack / Sauce Labs / LambdaTest exponen un endpoint Appium remoto; TapFlow apunta su cliente WebdriverIO a esa URL y ejecuta contra simuladores o devices reales gestionados por el proveedor.

### Tabla comparativa (costos y limites: **a validar**)

| Opcion | Pros | Cons | Costo aprox. (a validar) |
| --- | --- | --- | --- |
| **GitHub Actions `macos-*`** | Integrado al pipeline; simulador iOS gratis dentro del minutaje; control total del entorno (Xcode, WDA) | Solo **simulador** (no device real); minutos macOS facturan ~10x los de Linux; cold start lento de WDA | Incluido en plan GitHub; minutos macOS con multiplicador ~10x (a validar) |
| **BrowserStack App Automate** | Simuladores **y** devices reales; sin mantener infra; dashboards/video propios | Vendor lock-in del endpoint; tunel para apps internas; latencia de red | Plan por paralelos, ~rango cientos USD/mes (a validar) |
| **Sauce Labs** | Real Device Cloud + simuladores; buen soporte Appium 3 (a validar) | Similar lock-in; config de capabilities propietaria | Plan por paralelos, similar a BrowserStack (a validar) |
| **LambdaTest** | Real devices; suele ser mas economico (a validar) | Catalogo de devices/versionado variable | Tier economico, ~rango bajo USD/mes (a validar) |

> Recomendacion inicial: para humo/regresion iOS, **GitHub Actions `macos-*` + simulador** es lo mas barato y reproducible. Para cobertura en **device real** (gestos finos, permisos de sistema, performance real), un **device farm** es el camino. Ambos se modelan como un `profile` distinto; el spec no cambia.

---

## 3. Diseno de profiles iOS (listos para el futuro)

Los profiles iOS viven en `tapflow.config.yaml` junto a los de Android. Estan **definidos pero inactivos** hasta tener runner macOS. Comparten estructura con los profiles Android (ver [10 - Config: referencia](10-config-referencia.md)); solo cambian `platform`/capabilities.

```yaml
# tapflow.config.yaml (extracto) — profiles iOS disenados, ejecucion diferida
profiles:
  # --- Android, activo hoy (ver docs/02) ---
  android-real:
    platform: android
    automationName: UiAutomator2
    udid: "RZ8N20XXXXX"
    app: ./builds/app-debug.apk

  # --- iOS simulador: corre en CI macOS o device farm ---
  ios-simulator:
    platform: ios
    capabilities:
      platformName: iOS
      "appium:automationName": XCUITest
      "appium:deviceName": "iPhone 15"
      "appium:platformVersion": "17.5"     # a validar segun runtime instalado
      "appium:app": ./builds/MyApp.app     # build de simulador (.app)
    mirror: false        # el mirror scrcpy es Android-only; iOS no lo usa

  # --- iOS device real: requiere firma + farm o Mac con device conectado ---
  ios-real:
    platform: ios
    capabilities:
      platformName: iOS
      "appium:automationName": XCUITest
      "appium:deviceName": "iPhone de QA"
      "appium:platformVersion": "17.5"
      "appium:udid": "00008110-000A1B2C3D4E5F6G"   # UDID real del device
      "appium:app": ./builds/MyApp.ipa            # .ipa firmada
      # firma de WebDriverAgent (referencia, no profundizamos aqui):
      "appium:xcodeOrgId": "ABCDE12345"
      "appium:xcodeSigningId": "Apple Development"
      "appium:updatedWDABundleId": "com.miorg.WebDriverAgentRunner"
```

Notas de diseno:

- **`platformName: iOS` + `appium:automationName: XCUITest`** es el par obligatorio (hecho); en Android es `UiAutomator2`.
- El **`mirror` se desactiva** en profiles iOS: el espejo live de TapFlow se basa en scrcpy/adb, que son Android-only (ver [03 - Observabilidad](03-observabilidad-mirror-dashboard.md)). El **dashboard** si funciona en iOS via el fallback de screenshots de Appium (`takeScreenshot`), porque ese stream no depende de scrcpy.
- Los **selectores** se resuelven por plataforma: en iOS `testID`/`Semantics.identifier` mapean a `accessibilityIdentifier` y la estrategia `accessibility id` de Appium funciona de forma uniforme. En Android el mapeo no es uniforme (ver [05 - Specs y selectores](05-specs-y-selectores.md)). El mismo spec sirve para ambos porque el selector se resuelve segun el `platform` del profile activo.

---

## 4. iOS device real: firma y provisioning (solo referencia)

Para device real hay que satisfacer requisitos de Apple **antes** de que Appium pueda controlarlo. Esto es responsabilidad del runner macOS / farm, no de TapFlow. Resumen (no profundizamos):

| Requisito | Que es | Donde se configura |
| --- | --- | --- |
| **UDID real** | Identificador del dispositivo fisico | `appium:udid` del profile `ios-real` |
| **Firma de WDA** | WebDriverAgent debe firmarse con un Apple Development Team y un bundle id propio | `appium:xcodeOrgId`, `appium:xcodeSigningId`, `appium:updatedWDABundleId` |
| **Provisioning profile** | Perfil que autoriza instalar WDA y la app en ese device | Cuenta de desarrollador Apple; gestionado por Xcode/farm |
| **`.ipa` firmada** | La app bajo prueba, firmada para ese provisioning | `appium:app` del profile |
| **Permisos de sistema** | Dialogos de ubicacion/camara/notificaciones | Auto-aceptar via capabilities de XCUITest o manejarlos como steps |

En un **device farm** la mayoria de esto lo gestiona el proveedor (suben `.ipa`, ellos firman/instalan WDA). En un **Mac propio con device conectado** lo gestionas tu via Xcode. En ambos casos, desde TapFlow solo cambias el `profile`.

---

## 5. CI/CD para Android (lo accionable hoy)

Esto **funciona ya**. El runner Linux de GitHub Actions soporta **KVM**, asi que el emulador Android arranca con aceleracion por hardware. El pipeline:

1. Instala Node (rango Appium 3) + Appium 3 + el SDK Android.
2. Arranca un emulador con KVM.
3. Corre `tf run --headless --report allure --report junit`.
4. Sube la carpeta de corrida como artefacto.
5. Publica el reporte Allure.

```yaml
# .github/workflows/android-e2e.yml
name: TapFlow Android E2E

on:
  push:
    branches: [main]
  pull_request:

jobs:
  android-e2e:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        api-level: [34]      # nivel de API del emulador
    steps:
      - uses: actions/checkout@v4

      # Node en el rango soportado por Appium 3 (hecho: ^20.19 || ^22.12 || >=24)
      - uses: actions/setup-node@v4
        with:
          node-version: '22'    # 22 LTS recomendado
      - run: node -v && npm -v   # npm debe ser >=10

      - name: Instalar dependencias del proyecto
        run: npm ci

      - name: Instalar Appium 3 + driver uiautomator2
        run: |
          npm i -g appium@3
          appium driver install uiautomator2
          appium --version

      # KVM para acelerar el emulador (clave para que no sea lentisimo)
      - name: Habilitar KVM
        run: |
          echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' \
            | sudo tee /etc/udev/rules.d/99-kvm4all.rules
          sudo udevadm control --reload-rules
          sudo udevadm trigger --name-match=kvm

      # Cache de AVD para acelerar arranques sucesivos
      - name: Cache AVD
        uses: actions/cache@v4
        id: avd-cache
        with:
          path: |
            ~/.android/avd/*
            ~/.android/adb*
          key: avd-${{ matrix.api-level }}

      # Diagnostico de entorno antes de correr (ver docs/04)
      - name: TapFlow doctor
        run: npx tf doctor --platform android --json || exit 2

      # Arranca emulador con KVM y corre TapFlow en headless
      - name: TapFlow run (headless)
        uses: reactivecircus/android-emulator-runner@v2
        with:
          api-level: ${{ matrix.api-level }}
          arch: x86_64
          force-avd-creation: true
          emulator-options: -no-window -no-snapshot -noaudio -no-boot-anim -gpu swiftshader_indirect
          disable-animations: true
          script: |
            npx tf run \
              --profile android-ci \
              --headless \
              --tag smoke \
              --report allure --report junit

      # Subir la carpeta de corrida (run.json, junit.xml, allure-results, screenshots, video)
      - name: Subir artefactos de la corrida
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: tapflow-run-api${{ matrix.api-level }}
          path: reports/   # carpeta autocontenida por corrida (ver docs/07)

      # Publicar Allure como reporte navegable
      - name: Generar reporte Allure
        if: always()
        run: npx allure generate reports/**/allure-results --clean -o allure-report

      - name: Subir reporte Allure
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: allure-report-api${{ matrix.api-level }}
          path: allure-report/
```

> El `script:` del action `android-emulator-runner` corre **dentro** del contexto con el emulador ya booteado y `adb` disponible. Alli es donde llamamos `tf run`. El `appium server` puede levantarse de forma transparente por TapFlow (modo embebido) o como step previo; ver [02 - Entorno Android en Linux](02-entorno-android-linux.md) y [04 - Comandos CLI](04-comandos-cli.md).

---

## 6. Modo headless / CI de TapFlow

En CI no hay humano mirando: el espejo y el dashboard interactivo no aportan y consumen recursos. TapFlow tiene un modo **headless** explicito.

| Aspecto | Comportamiento en `--headless` |
| --- | --- |
| **Mirror (scrcpy)** | Desactivado. `--headless` implica `--no-mirror` (ver [04 - Comandos CLI](04-comandos-cli.md)). |
| **Dashboard en vivo** | Servidor WebSocket apagado. Opcionalmente se emite un **snapshot estatico** (HTML del dashboard ya renderizado) como artefacto, sin servidor. |
| **Reportes** | Activos: `--report allure --report junit` (y/o `json`, `html`). Son el output que importa en CI. |
| **Logs** | A `stdout` (formato compatible con el viewer del runner) + `appium.log`/`device.log` en la carpeta de corrida. |
| **Exit code** | Determina si el build pasa o falla (ver abajo). |

### Exit codes para fallar el build

TapFlow usa codigos de salida estables (definidos en [04 - Comandos CLI](04-comandos-cli.md)):

| Code | Significado | Efecto en CI |
| --- | --- | --- |
| `0` | OK — todos los specs pasaron | Build verde |
| `1` | Fallos de prueba (uno o mas steps/specs fallidos) | Build rojo, **pero** se distingue de error de entorno |
| `2` | Error de entorno/config (config invalida, Appium/driver/adb ausente, profile inexistente, `doctor` con `fail`) | Build rojo por infraestructura, no por la app |

Esta separacion permite al pipeline reaccionar distinto: un `1` significa "tu app rompio una prueba"; un `2` significa "el runner esta mal configurado". Patron recomendado:

```bash
npx tf doctor --platform android --json || exit 2   # corta temprano si el entorno esta roto
npx tf run --headless --report allure --report junit
# exit 1 -> fallo de test (build rojo, revisar app); exit 2 -> entorno (revisar runner)
```

Los artefactos (carpeta de corrida, Allure) se suben **siempre** (`if: always()`) para poder diagnosticar incluso cuando el exit code es `!= 0`. Ver [07 - Reportes y artefactos](07-reportes-y-artefactos.md).

---

## 7. Paralelismo y matrices

Hay dos ejes de paralelismo, combinables:

### 7.1 Matriz de profiles / dispositivos (nivel CI)

Usa la `matrix` de GitHub Actions para abrir un job por cada profile o nivel de API. Cada job es un runner aislado con su propio emulador:

```yaml
strategy:
  fail-fast: false           # un device que falla no cancela los demas
  matrix:
    include:
      - profile: android-ci
        api-level: 34
      - profile: android-ci-tablet
        api-level: 33
# ...
- run: npx tf run --profile ${{ matrix.profile }} --headless --report junit
```

### 7.2 Sharding de specs por tag (nivel TapFlow)

Para repartir un suite grande entre varios jobs, particiona por **tag** con `--tag` (flag repetible, ver [04 - Comandos CLI](04-comandos-cli.md)). Cada shard corre un subconjunto y produce su propio `junit.xml`; el reporte se consolida al juntar los artefactos:

```yaml
strategy:
  fail-fast: false
  matrix:
    shard: [smoke, checkout, profile-settings]
steps:
  # ...arranque de emulador...
  - run: npx tf run --profile android-ci --headless --tag ${{ matrix.shard }} --report junit
  - uses: actions/upload-artifact@v4
    if: always()
    with:
      name: junit-${{ matrix.shard }}
      path: reports/**/junit.xml
```

```mermaid
graph TD
  CI[Pipeline CI] --> M{Matriz}
  M -->|profile=android-ci, tag=smoke| J1[Job/runner 1 + emulador]
  M -->|profile=android-ci, tag=checkout| J2[Job/runner 2 + emulador]
  M -->|profile=ios-simulator (macOS)| J3[Job/runner 3 + simulador]
  J1 --> R[junit + allure-results]
  J2 --> R
  J3 --> R
  R --> AGG[Reporte consolidado]
```

> Sharding por **archivo de spec** (en vez de tag) es una alternativa equivalente y queda **a validar** segun como reparta TapFlow los specs internamente. El tag es el mecanismo de particion soportado de base.

---

## 8. TapFlow es agnostico de CI

TapFlow **no depende de GitHub Actions**. Lo unico que pide a un runner es el **entorno de [02 - Entorno Android en Linux](02-entorno-android-linux.md)**: Node en el rango de Appium 3, npm >=10, Appium 3 con el driver `uiautomator2`, el SDK Android (`ANDROID_HOME`, `adb`, `JAVA_HOME`) y, para correr emulador, KVM. Si eso existe, `tf run --headless` funciona igual en:

| Runner | Notas |
| --- | --- |
| GitHub Actions (`ubuntu-latest`) | KVM disponible; ejemplo de la seccion 5 |
| GitLab CI | Necesita runner con KVM (shell/Docker privilegiado o device fisico conectado) |
| Jenkins (agente Linux) | Mismo set de herramientas; util para device real cableado al agente |
| Self-hosted / on-prem | Cualquier maquina que pase `tf doctor --platform android` |

El contrato es siempre el mismo:

```bash
tf doctor --platform android   # debe pasar (exit 0)
tf run --headless --report junit --report allure
# consumir exit code + carpeta de corrida
```

Para iOS, el contrato es identico pero el runner debe ser **macOS** (CI o farm) y pasar `tf doctor --platform ios` (que valida Xcode/WDA en vez de SDK Android). El comando, los specs y los reportes no cambian: cambia el `profile` y el runner. Esa es justamente la promesa de disenar iOS ahora y diferir solo su ejecucion.

---

[Volver al indice](../README.md) | Relacionados: [04 - Comandos CLI](04-comandos-cli.md) - [07 - Reportes y artefactos](07-reportes-y-artefactos.md) - [02 - Entorno Android en Linux](02-entorno-android-linux.md)
