# Entorno Android en Linux

_Guia paso a paso para dejar una maquina Linux (Arch) lista para correr TapFlow contra dispositivos Android fisicos y emuladores, con soporte para el espejo en vivo (scrcpy)._

[Volver al indice](../README.md) | Relacionados: [Arquitectura](01-arquitectura.md) · [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) · [Comandos CLI](04-comandos-cli.md)

---

## Objetivo

Este documento describe como preparar el **entorno real del usuario**: Linux (Arch), Android primero. Al terminar deberias poder:

1. Ejecutar `tapflow doctor` y ver todos los checks en verde.
2. Listar al menos un dispositivo (fisico o emulador) con `adb devices -l`.
3. Lanzar una corrida con `tapflow run` usando el driver **uiautomator2** de Appium 3.
4. Ver el **espejo en vivo** del dispositivo via `scrcpy` (ventana nativa) o el dashboard web (ver [03-observabilidad](03-observabilidad-mirror-dashboard.md)).

> iOS local **no aplica en Linux** (requiere macOS/Xcode/WebDriverAgent). Se disena pero se difiere a CI/cloud: ver [09-ci-cd-e-ios](09-ci-cd-e-ios.md).

El flujo de dependencias del entorno es:

```mermaid
graph TD
  A[Node >=20.19 / npm >=10] --> B[Appium 3 global]
  B --> C[driver uiautomator2]
  D[JDK java-openjdk] --> E[Android SDK + platform-tools/adb]
  E --> C
  E --> F[scrcpy live mirror]
  E --> G[Emulador AVD + KVM]
  E --> H[Dispositivo fisico USB/TCP]
  C --> I[tapflow run]
  F --> I
  G --> I
  H --> I
```

---

## 1. Baseline runtime: Node y npm

Appium 3 requiere **npm >= 10** y Node en el rango **`^20.19.0 || ^22.12.0 || >=24.0.0`** (Node 22 LTS es el recomendado).

Verifica lo que tienes instalado:

```bash
node --version    # debe caer en ^20.19.0 || ^22.12.0 || >=24.0.0
npm --version     # debe ser >= 10
```

Si tu version no entra en el rango, **no uses el Node del sistema para esto**: usa un gestor de versiones. Recomendado en Arch:

```bash
# Opcion A: fnm (rapido, escrito en Rust)
paru -S fnm-bin          # o: cargo install fnm
fnm install 22
fnm use 22
fnm default 22

# Opcion B: nvm
paru -S nvm
source /usr/share/nvm/init-nvm.sh
nvm install 22
nvm use 22
nvm alias default 22
```

> Recomendacion de diseno: TapFlow fija el rango de Node soportado en su `package.json` (`engines`) y `tapflow doctor` valida que el Node activo lo cumpla. Esto evita el clasico "funciona en mi maquina pero el driver no instala".

---

## 2. Appium 3 global + driver uiautomator2

Appium 3 es **GA desde agosto 2025**. Instala el servidor de forma global y el driver de Android:

```bash
# Servidor Appium 3 global
npm install -g appium

# Driver Android (UiAutomator2)
appium driver install uiautomator2

# Setup asistido: instala dependencias y drivers recomendados
appium setup
```

Verifica la instalacion:

```bash
appium --version          # debe reportar 3.x
appium driver list        # uiautomator2 debe aparecer como "installed"
```

Salida esperada (abreviada) de `appium driver list`:

```text
✔ Listing available and installed drivers
- uiautomator2@<version> [installed (npm)]
- xcuitest [not installed]   (solo macOS)
...
```

> El driver **xcuitest** (iOS) solo funciona en macOS; en Linux lo veras como "not installed" y no se usa. No intentes instalarlo aqui.

Notas:

- TapFlow **no** se casa con un framework de app. El MVP usa **uiautomator2 + identificadores de accesibilidad** (resource-id / accessibility id) contra React Native, Flutter y nativo. Ver [05-specs-y-selectores](05-specs-y-selectores.md) y [06-testability-kit](06-testability-kit.md).
- Para acceso profundo al arbol Flutter existen drivers adicionales (`appium-flutter-integration-driver` recomendado sobre el legacy `appium-flutter-driver`), pero **no son requisito del entorno base**. Ver [06-testability-kit](06-testability-kit.md).

---

## 3. Android toolchain en Arch

Necesitas tres piezas: un **JDK**, el **Android SDK** (con `cmdline-tools` y `platform-tools`/`adb`) y las **variables de entorno** que los apuntan.

### Tabla requisito -> uso

| Requisito | Paquete (Arch) | Para que sirve | Variable asociada |
|---|---|---|---|
| JDK | `jdk-openjdk` (o `jdk17-openjdk`) | Compilar/ejecutar herramientas del SDK; lo usa el driver y `sdkmanager` | `JAVA_HOME` |
| platform-tools (adb) | `android-tools` (pacman) o `android-sdk-platform-tools` (AUR) | `adb` para hablar con dispositivos/emulador; lo comparten Appium y scrcpy | parte de `ANDROID_HOME` |
| cmdline-tools | `android-sdk-cmdline-tools-latest` (AUR) | `sdkmanager`, `avdmanager` para instalar plataformas y crear AVDs | `ANDROID_HOME` |
| Emulador | `android-emulator` (AUR) + system image | Correr AVDs sin hardware fisico | `ANDROID_HOME` |
| SDK base | `android-sdk` (AUR) | Raiz del SDK | `ANDROID_HOME` / `ANDROID_SDK_ROOT` |

> Decision de empaquetado (a validar segun preferencia): hay **dos rutas validas** en Arch.
> - **Ruta minima (pacman):** `pacman -S jdk-openjdk android-tools` te da `adb`/`fastboot` y un JDK. Suficiente para **dispositivo fisico + scrcpy** sin emulador.
> - **Ruta completa (AUR):** `android-sdk`, `android-sdk-cmdline-tools-latest`, `android-sdk-platform-tools`, `android-emulator` para tener emulador y `sdkmanager`/`avdmanager`. Si usas esta ruta, **no** instales tambien `android-tools` por pacman para evitar dos `adb` distintos (ver gotcha de version de adb).

### Instalacion (ruta completa AUR)

```bash
# JDK
sudo pacman -S jdk-openjdk

# SDK via AUR (paru/yay)
paru -S android-sdk android-sdk-cmdline-tools-latest android-sdk-platform-tools android-emulator

# El SDK de AUR vive en /opt/android-sdk y suele requerir permisos de grupo:
sudo groupadd -f android-sdk
sudo gpasswd -a "$USER" android-sdk
sudo setfacl -R -m g:android-sdk:rwx /opt/android-sdk
sudo setfacl -d -m g:android-sdk:rwx /opt/android-sdk
# cerrar sesion / volver a entrar para aplicar el grupo
```

### Variables de entorno

Anade a tu `~/.bashrc`, `~/.zshrc` o `~/.config/fish/config.fish`:

```bash
# JDK (ajusta segun tu instalacion; archlinux-java status lista las disponibles)
export JAVA_HOME=/usr/lib/jvm/default

# Android SDK (ruta AUR /opt/android-sdk; si instalaste manual, apunta a tu carpeta)
export ANDROID_HOME=/opt/android-sdk
export ANDROID_SDK_ROOT="$ANDROID_HOME"   # alias legacy que algunas tools aun leen

# PATH: platform-tools (adb), emulator, cmdline-tools, AVD
export PATH="$PATH:$ANDROID_HOME/platform-tools"
export PATH="$PATH:$ANDROID_HOME/emulator"
export PATH="$PATH:$ANDROID_HOME/cmdline-tools/latest/bin"
```

Verifica:

```bash
echo "$JAVA_HOME" "$ANDROID_HOME"
java -version
adb --version          # anota esta version: scrcpy y Appium deben usar la MISMA
sdkmanager --version
avdmanager list avd
```

> Si usaste la ruta minima por pacman, `ANDROID_HOME` puede no existir como tal. En ese caso al menos `adb` esta en el PATH del sistema. `tapflow doctor` te avisara que falta `ANDROID_HOME` para crear/gestionar AVDs.

---

## 4. scrcpy (espejo en vivo)

`scrcpy` es el motor del **live mirror**, una de las features estrella de TapFlow. Para la ventana **nativa** local basta con tenerlo instalado; para el espejo **en el dashboard web** se usa un server tipo `ws-scrcpy` que empuja `scrcpy-server` al dispositivo via adb y multiplexa video/control sobre un WebSocket (ver [03-observabilidad](03-observabilidad-mirror-dashboard.md)).

```bash
sudo pacman -S scrcpy
scrcpy --version
```

Requisitos del dispositivo: **Android 5.0+ (API 21+)** y **USB debugging** activo.

### Gotcha verificado: misma version de adb

`scrcpy` y Appium/UiAutomator2 **coexisten** en el mismo dispositivo (scrcpy solo espeja el display; Appium maneja la UI). Pero ambos invocan `adb`, y si usan **binarios `adb` de versiones distintas**, cada uno reinicia el servidor adb del otro y rompen las conexiones.

Mitigaciones:

- Mantener **un solo `adb`** en el sistema (no mezclar el `adb` de `android-tools` por pacman con el de `android-sdk-platform-tools` por AUR).
- Forzar el binario via variable de entorno `ADB` o asegurar que el `adb` del PATH sea el de `$ANDROID_HOME/platform-tools`:

```bash
export ADB="$ANDROID_HOME/platform-tools/adb"
which adb && adb --version
```

- Con **varios dispositivos** conectados, especificar siempre el serial:

```bash
scrcpy --serial <SERIAL>      # ver SERIAL con: adb devices -l
```

> TapFlow propaga el serial seleccionado (flag de `tapflow run`) tanto a Appium como a scrcpy para que ambos hablen con el **mismo** dispositivo. Ver [04-comandos-cli](04-comandos-cli.md).

---

## 5. Emulador en Linux (AVD)

### Aceleracion por hardware (KVM)

El emulador de Android usa **KVM** en Linux. Verifica y habilita:

```bash
# Verifica soporte de virtualizacion de la CPU
LC_ALL=C lscpu | grep -i virtualization     # debe mostrar VT-x (Intel) o AMD-V

# Verifica que /dev/kvm existe y es accesible
ls -l /dev/kvm

# Anade tu usuario al grupo kvm si no tienes permiso
sudo gpasswd -a "$USER" kvm
# cerrar sesion / volver a entrar
```

Comprobacion rapida de aceleracion:

```bash
emulator -accel-check    # debe reportar "KVM (version ...) is installed and usable"
```

### Crear un AVD

```bash
# 1. Instala una system image (x86_64 con Google APIs es lo mas comun en CI/desktop)
sdkmanager "platform-tools" "platforms;android-34" "system-images;android-34;google_apis;x86_64"

# 2. Acepta licencias
sdkmanager --licenses

# 3. Crea el AVD
avdmanager create avd \
  --name tapflow-pixel \
  --package "system-images;android-34;google_apis;x86_64" \
  --device "pixel_6"

# 4. Verifica
avdmanager list avd
```

### Arrancar y verificar

```bash
# Arranca (en otra terminal o con &)
emulator -avd tapflow-pixel -gpu host

# En otra terminal, espera a que termine de bootear
adb wait-for-device
adb devices -l           # debe aparecer "emulator-5554  device ..."
```

> El emulador se ve igual que un dispositivo fisico para Appium y scrcpy. El espejo en vivo tambien funciona contra emulador.

---

## 6. Dispositivo fisico

### Habilitar depuracion

1. En el telefono: **Ajustes -> Acerca del telefono** y toca 7 veces **Numero de compilacion** para activar **Opciones de desarrollador**.
2. En **Opciones de desarrollador**, activa **Depuracion por USB** (USB debugging).
3. Conecta por USB. En el telefono aparece un dialogo **"Permitir depuracion USB"** con la huella RSA del equipo: marca **"Siempre permitir desde este equipo"** y acepta.

Verifica:

```bash
adb devices -l
```

Salida esperada:

```text
List of devices attached
RZ8N12ABCDE      device usb:1-2 product:lineage_a52q model:SM_A525F device:a52q transport_id:3
```

Si ves `unauthorized` en lugar de `device`, no aceptaste el dialogo RSA (ver Troubleshooting).

### adb sobre TCP/IP (wireless, opcional)

Util para no depender del cable (y para liberar el puerto USB):

```bash
# Con el dispositivo conectado por USB primero:
adb tcpip 5555
adb shell ip route        # para averiguar la IP del telefono (o miralo en Ajustes -> Wi-Fi)
adb connect 192.168.1.50:5555
adb devices -l            # ahora aparece como 192.168.1.50:5555  device
```

> Android 11+ tambien soporta **Wireless debugging** con emparejamiento por codigo (`adb pair <ip:port>`). El espejo por scrcpy funciona igual sobre TCP/IP, aunque con mayor latencia que por USB.

---

## 7. Que valida `tapflow doctor`

`tapflow doctor` (alias `tf doctor`) es el comando de diagnostico del entorno. Recorre una checklist y, por cada check, ejecuta un comando interno y reporta verde/rojo. **Decision de diseno:** los checks de iOS solo se muestran en macOS; en Linux se omiten o se marcan como N/A con un puntero a [09-ci-cd-e-ios](09-ci-cd-e-ios.md).

### Checklist y comando interno por check

| Check | Comando interno | Verde si... |
|---|---|---|
| Node version | lee `process.version` | cae en `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0` |
| npm version | `npm --version` | `>= 10` |
| Appium server | `appium --version` | reporta 3.x |
| Driver uiautomator2 | `appium driver list` + `appium driver doctor uiautomator2` | instalado y doctor sin errores |
| JAVA_HOME / JDK | env `JAVA_HOME` + `java -version` | seteado y JDK valido |
| ANDROID_HOME | env `ANDROID_HOME`/`ANDROID_SDK_ROOT` | seteado y la carpeta existe |
| adb | `adb --version` | presente; guarda la version para comparar con scrcpy |
| Dispositivos | `adb devices -l` | al menos 1 en estado `device` |
| scrcpy (live mirror) | `which scrcpy` + `scrcpy --version` | presente (warning, no error, si falta) |
| KVM (emulador) | `ls /dev/kvm` + grupo `kvm` | accesible (warning si solo usaras fisico) |

### Salida de ejemplo

```text
$ tapflow doctor

TapFlow doctor — entorno Android (Linux)

  Runtime
  ✔ Node v22.14.0           (rango ^20.19 || ^22.12 || >=24)
  ✔ npm 10.9.2              (>= 10)

  Appium
  ✔ Appium 3.0.4
  ✔ driver uiautomator2     instalado
  ✔ appium driver doctor uiautomator2   (0 errores, 0 warnings)

  Android toolchain
  ✔ JAVA_HOME               /usr/lib/jvm/default (OpenJDK 17.0.11)
  ✔ ANDROID_HOME            /opt/android-sdk
  ✔ adb 1.0.41 (35.0.2)     binario: /opt/android-sdk/platform-tools/adb
  ✔ scrcpy 2.7              /usr/bin/scrcpy

  Dispositivos
  ✔ 1 dispositivo listo     RZ8N12ABCDE (SM_A525F, Android 14)

  Emulador
  ✔ /dev/kvm accesible      (grupo kvm: ok)

  iOS
  ⏭ omitido en Linux        ver docs/09-ci-cd-e-ios.md

  Resultado: LISTO ✔   (0 errores, 0 warnings)
```

Ejemplo con fallos (rojo):

```text
  ✖ adb unauthorized        RZ8N12ABCDE (acepta el dialogo RSA en el telefono)
  ✖ ANDROID_HOME            no seteado (exporta ANDROID_HOME=/opt/android-sdk)
  ⚠ scrcpy                  no encontrado (live mirror nativo deshabilitado)

  Resultado: 2 errores, 1 warning
```

---

## 8. Troubleshooting comun

| Sintoma | Causa probable | Solucion |
|---|---|---|
| `adb devices` muestra `unauthorized` | No aceptaste el dialogo RSA, o cache RSA vieja | Reconecta el cable; acepta "Siempre permitir" en el telefono. Si no aparece el dialogo: `adb kill-server && adb start-server`, o revoca autorizaciones en Opciones de desarrollador y reconecta |
| scrcpy y Appium se desconectan mutuamente | Dos binarios `adb` de versiones distintas reinician el server | Usa **un solo** `adb`; fija `export ADB=$ANDROID_HOME/platform-tools/adb`; no mezcles `android-tools` (pacman) con `platform-tools` (AUR). Compara `adb --version` |
| `ANDROID_HOME` not set / `sdkmanager: command not found` | Variables o PATH sin exportar | Exporta `ANDROID_HOME`/`ANDROID_SDK_ROOT` y anade `cmdline-tools/latest/bin`, `platform-tools`, `emulator` al PATH; reinicia la shell |
| Emulador lento o "KVM not usable" | Falta acceso a `/dev/kvm` o virtualizacion desactivada | `gpasswd -a $USER kvm` y re-login; activa VT-x/AMD-V en BIOS/UEFI; verifica con `emulator -accel-check` |
| `uiautomator2` server no instala en el dispositivo | App firmada/perfil restringido, o adb sin permiso de instalar | Asegura `device` (no `unauthorized`); revisa "Instalar via USB" en Opciones de desarrollador (algunas ROMs Xiaomi/MIUI lo bloquean); reintenta `appium driver doctor uiautomator2` |
| `JAVA_HOME` apunta a un JRE o version vieja | Multiples JDK instalados | `archlinux-java status` y `archlinux-java set java-17-openjdk`; exporta `JAVA_HOME` al JDK correcto |
| Dispositivo no aparece por USB | Cable de solo carga o permisos udev | Usa cable de datos; verifica con `lsusb`; agrega reglas udev de `android-udev` (AUR) si hace falta |

---

## 9. Requisitos iOS (solo referencia)

**No aplica en Linux.** iOS local es imposible sin macOS, Xcode y WebDriverAgent; el driver de Appium para iOS es **xcuitest** (solo macOS) y por eso aparece como "not installed" en este entorno.

La estrategia de TapFlow es **disenarlo y diferirlo a CI/cloud** (runners macOS o device farm). Toda la preparacion de iOS (instalacion de `xcuitest`, WebDriverAgent, simuladores vs dispositivos reales) se documenta en [09-ci-cd-e-ios](09-ci-cd-e-ios.md).

---

[Volver al indice](../README.md) | Relacionados: [Arquitectura](01-arquitectura.md) · [Observabilidad: mirror y dashboard](03-observabilidad-mirror-dashboard.md) · [Comandos CLI](04-comandos-cli.md)
