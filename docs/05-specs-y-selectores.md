# Specs YAML y resolucion de selectores

*Define el formato de specs YAML legibles para QA, el catalogo de acciones del motor, y como TapFlow resuelve un identificador logico de selector a una estrategia Appium real por plataforma y framework de app.*

[Volver al indice](../README.md) | Relacionados: [docs/01-arquitectura.md](01-arquitectura.md) · [docs/06-testability-kit.md](06-testability-kit.md) · [docs/04-comandos-cli.md](04-comandos-cli.md)

---

## 1. Vision general

TapFlow ofrece dos formas de escribir pruebas que comparten el MISMO runtime:

1. **Specs YAML** (`specs/*.yaml`): formato declarativo, orientado a QA manual y a personas que no escriben TypeScript. Cada paso es una accion con parametros.
2. **Modo TypeScript avanzado** (`*.spec.ts`): API programatica (`mobile.tap`, `mobile.type`, `mobile.expectVisible`) para automation con logica, datos dinamicos, helpers y aserciones complejas.

> **Decision de diseno** (no es un hecho externo): para specs YAML NO se necesita Mocha ni Cucumber. TapFlow construye un **interprete de pasos propio** sobre WebdriverIO. Mocha/Cucumber aplican SOLO al modo TypeScript avanzado. Los reporteros (Allure/JUnit/JSON) se emiten directamente desde el motor a partir del [modelo de eventos](01-arquitectura.md).

La pieza clave que une ambos mundos es el **selector-resolver**: traduce un identificador logico (`pantalla.elemento.accion`) a una estrategia Appium concreta (accessibility id, resource-id, etc.) dependiendo de la plataforma y el framework de la app bajo prueba.

```mermaid
graph TD
  A[specs/login.yaml] -->|interprete de pasos| C[Runtime WebdriverIO]
  B[login.spec.ts mobile.*] -->|API| C
  C -->|identificador logico| R[selector-resolver]
  R -->|strategy + value por plataforma| D[Driver UiAutomator2 / XCUITest]
  C -->|emite| E[Event Bus: step.start/pass/fail, screenshot.captured]
```

---

## 2. Formato de spec YAML

Un spec tiene tres claves de nivel superior:

| Clave   | Tipo            | Obligatorio | Descripcion |
|---------|-----------------|-------------|-------------|
| `name`  | string          | Si          | Nombre legible del caso de prueba. Se usa en reportes (Allure/JUnit) como nombre del test. |
| `tags`  | string[]        | No          | Etiquetas para filtrar (`--tag`). Ej: `smoke`, `login`, `regression`. |
| `steps` | step[]          | Si          | Lista ordenada de pasos. Cada paso es un mapa con una unica clave de accion. |

Opcionalmente, a nivel raiz se admiten bloques de configuracion local:

| Clave        | Tipo   | Descripcion |
|--------------|--------|-------------|
| `vars`       | mapa   | Variables locales del spec (ver [seccion 9](#9-timeouts-retries-y-datos-parametrizables)). |
| `defaults`   | mapa   | Overrides de `timeout`/`retries` para todos los pasos del spec. |

### 2.1 Ejemplo completo: `specs/login.yaml`

```yaml
name: Login con credenciales validas
tags: [smoke, login]

# Variables locales; pueden venir de env con sintaxis ${env:VAR}
vars:
  user: ${env:TAPFLOW_TEST_USER}
  pass: ${env:TAPFLOW_TEST_PASS}

defaults:
  timeout: 8000      # ms por defecto para waits de este spec
  retries: 0         # reintentos por paso

steps:
  - launchApp: {}                              # usa app del profile activo

  - waitForVisible: { target: login.email.input }

  - type:
      target: login.email.input
      text: ${user}

  - type:
      target: login.password.input
      text: ${pass}
      hideKeyboardAfter: true

  - tap: { target: login.submit.button }

  - waitForVisible:
      target: home.welcome.label
      timeout: 12000                           # override puntual

  - assertText:
      target: home.welcome.label
      contains: "Hola"

  - screenshot: { name: home-cargado }

  - assertNotVisible: { target: login.error.banner }
```

Notas:

- Cada paso es un mapa con **una sola clave** (la accion). Sus parametros van anidados.
- `target` siempre es un **identificador logico** del catalogo `selectors.yaml`, nunca un selector crudo (ver [seccion 4](#4-modelo-de-selectores)).
- Para acciones sin parametros se admite la forma corta `- back: {}` o `- back`.

---

## 3. Catalogo de acciones

El interprete soporta un conjunto fijo de acciones. Cada YAML step se compila a **una** llamada del runtime (que a su vez ejecuta una o varias llamadas WebdriverIO). La columna **MVP** marca lo que entra en el primer hito (ver [docs/08-roadmap-mvp.md](08-roadmap-mvp.md)).

### 3.1 Ciclo de vida de la app

| Accion         | Parametros                                  | Descripcion | MVP |
|----------------|---------------------------------------------|-------------|-----|
| `launchApp`    | `appId?`, `args?`                           | Lanza la app del profile activo (o `appId` explicito). | Si |
| `terminateApp` | `appId?`                                     | Cierra/mata la app en primer plano. | Si |
| `deepLink`     | `url`                                        | Abre un deep link / universal link (`adb shell am start -a VIEW -d <url>` en Android). | No |

### 3.2 Esperas y sincronizacion

| Accion          | Parametros                          | Descripcion | MVP |
|-----------------|-------------------------------------|-------------|-----|
| `waitForVisible`| `target`, `timeout?`                | Espera a que el elemento exista y este visible. | Si |
| `waitForGone`   | `target`, `timeout?`                | Espera a que el elemento desaparezca / deje de estar visible. | Si |
| `wait`          | `ms`                                | Pausa fija (anti-patron; preferir waits explicitos). | Si |

### 3.3 Interaccion

| Accion       | Parametros                                          | Descripcion | MVP |
|--------------|-----------------------------------------------------|-------------|-----|
| `tap`        | `target`                                            | Un toque sobre el elemento. | Si |
| `doubleTap`  | `target`                                            | Doble toque. | No |
| `longPress`  | `target`, `duration?` (ms, def. 1000)               | Pulsacion larga. | No |
| `type`       | `target`, `text`, `hideKeyboardAfter?` (bool)       | Escribe texto en un input. | Si |
| `clearText`  | `target`                                            | Limpia el contenido del input. | Si |
| `scroll`     | `target?`, `direction` (up/down/left/right), `amount?` | Scroll dentro de un contenedor o de la pantalla. | No |
| `swipe`      | `from`, `to` o `direction`, `duration?`             | Gesto de swipe (coordenadas relativas o por elemento). | No |
| `scrollToVisible` | `target`, `maxScrolls?` (def. 10), `direction?` | Hace scroll hasta que el elemento sea visible. | No |
| `back`       | (ninguno)                                           | Boton atras del sistema (Android `KEYCODE_BACK`). | Si |
| `pressKey`   | `key` (ej. `enter`, `back`, `home`, `keycode:66`)   | Envia una tecla / keycode. | No |
| `hideKeyboard`| (ninguno)                                          | Oculta el teclado virtual si esta abierto. | Si |
| `setOrientation` | `orientation` (portrait/landscape)               | Cambia la orientacion del dispositivo. | No |

### 3.4 Aserciones

| Accion          | Parametros                                  | Descripcion | MVP |
|-----------------|---------------------------------------------|-------------|-----|
| `assertVisible` | `target`, `timeout?`                        | Falla si el elemento no esta visible. | Si |
| `assertNotVisible` | `target`                                 | Falla si el elemento SI esta visible. | Si |
| `assertText`    | `target`, `contains?` o `equals?`           | Compara el texto del elemento. Usa `contains` (substring) o `equals` (exacto). | Si |

### 3.5 Artefactos

| Accion       | Parametros          | Descripcion | MVP |
|--------------|---------------------|-------------|-----|
| `screenshot` | `name?`             | Captura pantalla. Emite `screenshot.captured` al event bus (lo consumen dashboard y reportes). | Si |

> Todas las acciones emiten `step.start` y luego `step.pass` o `step.fail` al event bus, que alimenta dashboard, reporteros y logs de forma simultanea (ver [docs/03-observabilidad-mirror-dashboard.md](03-observabilidad-mirror-dashboard.md) y [docs/07-reportes-y-artefactos.md](07-reportes-y-artefactos.md)).

---

## 4. Modelo de selectores

### 4.1 Identificador logico

Los specs NUNCA contienen selectores crudos. En su lugar referencian un **identificador logico** con la forma:

```text
pantalla.elemento.rol
```

Ejemplos: `login.email.input`, `login.submit.button`, `home.welcome.label`, `cart.checkout.button`.

| Segmento   | Significado                                   | Ejemplos |
|------------|-----------------------------------------------|----------|
| `pantalla` | Nombre de la vista / screen.                  | `login`, `home`, `cart`, `settings` |
| `elemento` | Nombre semantico del componente.              | `email`, `password`, `submit`, `welcome` |
| `rol`      | Tipo/rol UI (sufijo estable).                 | `input`, `button`, `label`, `banner`, `list`, `item` |

**Regla de naming:** todo en minusculas, `snake_case` dentro de cada segmento si hace falta (`order_total.label`), separadas por puntos. El identificador es **estable y agnostico de plataforma**: el mismo `login.email.input` resuelve a estrategias distintas en Android y iOS sin tocar el spec.

### 4.2 Por que evitar XPath salvo ultimo recurso

| Estrategia                 | Estabilidad | Velocidad | Recomendacion |
|----------------------------|-------------|-----------|---------------|
| accessibility id           | Alta        | Alta      | **Preferida** |
| resource-id (`id`)         | Alta        | Alta      | **Preferida** (Android) |
| `-android uiautomator`     | Media       | Alta      | Para predicados puntuales |
| `-ios predicate string`    | Media       | Alta      | iOS, casos finos |
| XPath                      | Baja        | **Baja**  | Ultimo recurso |

XPath se evita porque: (a) depende de la jerarquia completa del arbol, que cambia con cualquier reestructuracion de layout; (b) es el matcher mas lento en UiAutomator2/XCUITest porque recorre todo el arbol de accesibilidad; (c) acopla el test a detalles internos de render (especialmente fragil en React Native y Flutter, donde el arbol nativo no es 1:1 con el arbol de widgets). Cuando no haya identificador estable, la solucion correcta es **agregarlo en la app** (ver [docs/06-testability-kit.md](06-testability-kit.md)), no escribir XPath.

---

## 5. Archivo `selectors.yaml`

`selectors.yaml` es el mapa central que traduce cada identificador logico a una estrategia/valor **por plataforma**. Vive junto a los specs (ej. `specs/selectors.yaml`) o en la raiz segun configuracion del proyecto.

### 5.1 Formato

```yaml
# specs/selectors.yaml
login.email.input:
  android: { strategy: id, value: "com.acme.app:id/email_field" }
  ios:     { strategy: accessibility id, value: "login.email.input" }

login.password.input:
  android: { strategy: id, value: "com.acme.app:id/password_field" }
  ios:     { strategy: accessibility id, value: "login.password.input" }

login.submit.button:
  # Mismo accessibility id en ambas plataformas -> forma corta compartida
  shared: { strategy: accessibility id, value: "login.submit.button" }

home.welcome.label:
  android: { strategy: id, value: "com.acme.app:id/welcome" }
  ios:     { strategy: accessibility id, value: "home.welcome.label" }

cart.row.item:
  # TextInput RN en Android no expone resource-id -> content-desc
  android: { strategy: accessibility id, value: "cart.row.item" }   # content-desc
  ios:     { strategy: accessibility id, value: "cart.row.item" }
```

Claves admitidas por entrada:

| Clave      | Descripcion |
|------------|-------------|
| `android`  | `{ strategy, value }` para Android. |
| `ios`      | `{ strategy, value }` para iOS. |
| `shared`   | `{ strategy, value }` usado en ambas plataformas (atajo cuando coinciden). |

Valores validos de `strategy`: `accessibility id`, `id` (resource-id), `-android uiautomator`, `-ios predicate string`, `-ios class chain`, `class name`, `xpath` (desaconsejado).

### 5.2 Como elige el resolver

El `selector-resolver` recibe el identificador logico y el `platform` del profile activo (ver [docs/10-config-referencia.md](10-config-referencia.md)) y resuelve asi:

1. Busca la entrada por identificador en `selectors.yaml`.
2. Si existe la clave de la plataforma actual (`android`/`ios`), usa ese `{strategy, value}`.
3. Si no, pero existe `shared`, usa `shared`.
4. Si la entrada NO existe en `selectors.yaml`, aplica **resolucion automatica** (ver [seccion 7](#7-estrategia-de-resolucion-automatica)) usando `project.framework`.
5. Si nada resuelve, falla con error claro: `Selector "login.email.input" no resoluble para platform=android (framework=react-native)`.

---

## 6. Tabla clave: mapeo por framework y plataforma

Esta es la regla central de TapFlow. Citada de los HECHOS VERIFICADOS (junio 2026): el mapeo de identificadores de testing a atributos nativos **NO es uniforme** entre plataformas, por eso la resolucion es **por plataforma** y nunca asume accessibility id para ambas.

| Framework de app | Plataforma | Identificador del dev          | Atributo nativo resultante                              | Estrategia Appium recomendada |
|------------------|------------|--------------------------------|--------------------------------------------------------|-------------------------------|
| **React Native** | iOS        | `testID`                       | `accessibilityIdentifier`                              | `accessibility id` |
| **React Native** | Android    | `testID` (View/Text/Button)    | `resource-id` (desde RN 0.64)                          | `id` (resource-id) |
| **React Native** | Android    | `testID` (**TextInput** y otros) | **NO** mapea a resource-id; requiere `content-desc` u otra | `accessibility id` (lee content-desc) — **CAVEAT** |
| **Flutter**      | Android    | `Semantics.identifier`         | `resource-id` via `AccessibilityNodeInfo.setViewIdResourceName` (Flutter 3.19+) | `id` (resource-id) |
| **Flutter**      | iOS        | `Semantics.identifier`         | `accessibilityIdentifier`                              | `accessibility id` |
| **Nativo**       | Android    | `android:id` / `resource-id`   | `resource-id`                                          | `id` (resource-id) |
| **Nativo**       | iOS        | `accessibilityIdentifier`      | `accessibilityIdentifier`                              | `accessibility id` |

### 6.1 El CAVEAT de React Native + TextInput (Android)

Este es el punto mas delicado. En Android, desde RN 0.64, `testID` se expone como `resource-id` para `View`/`Text`/`Button`, **pero NO para `TextInput`** (ni otros componentes). En esos casos el `testID` no llega como resource-id y hay que resolver por `content-desc` (estrategia `accessibility id` en Appium) u otra estrategia.

Consecuencia practica:

- Para un boton RN en Android: `strategy: id`, `value: "<package>:id/<testID>"`.
- Para un `TextInput` RN en Android: `strategy: accessibility id`, `value: "<testID>"` (resuelve via content-desc), siempre que el dev haya garantizado el content-desc (ver [docs/06-testability-kit.md](06-testability-kit.md)).

> **Anti-patron a evitar (lado dev):** poner `accessibilityLabel = testID`. `testID` es para automatizacion; `accessibilityLabel` es para lectores de pantalla. Son propiedades SEPARADAS y mezclarlas contamina la accesibilidad real. El helper de testability por defecto SOLO emite `testID`. El detalle vive en [docs/06-testability-kit.md](06-testability-kit.md).

---

## 7. Estrategia de resolucion automatica

Cuando un identificador NO esta en `selectors.yaml`, TapFlow intenta resolverlo automaticamente segun `project.framework` y la plataforma del profile. Esto reduce el boilerplate: en el caso comun (un solo accessibility id en ambas plataformas) no hace falta declarar el selector.

### 7.1 Algoritmo

```text
resolver(idLogico, platform, framework):
  1. entrada <- selectors.yaml[idLogico]
  2. si entrada existe:
       sel <- entrada[platform] ?? entrada.shared
       si sel existe -> return sel        # override explicito gana siempre
  3. # resolucion automatica (sin entrada explicita)
     value <- idLogico                    # el id logico ES el testID/Semantics.identifier
     candidatos <- ordenarCandidatos(framework, platform)
     para cada (strategy) en candidatos:
        si existe elemento con (strategy, value) -> return {strategy, value}
     return error("no resoluble")
```

`ordenarCandidatos` define el ORDEN de intento (primero el preferido, luego fallback):

| framework      | platform | Orden de estrategias intentadas |
|----------------|----------|---------------------------------|
| `react-native` | ios      | `accessibility id` |
| `react-native` | android  | `id` (resource-id) → `accessibility id` (content-desc, cubre TextInput) |
| `flutter`      | android  | `id` (resource-id) → `accessibility id` |
| `flutter`      | ios      | `accessibility id` |
| `native`       | android  | `id` (resource-id) → `accessibility id` |
| `native`       | ios      | `accessibility id` |

Resumen de la heuristica por defecto: **en iOS se usa accessibility id; en Android para React Native, `id` (resource-id) es la via primaria de `View`/`Text`/`Button` y se intenta primero, con `accessibility id` (content-desc) como fallback correcto para `TextInput` y otros componentes que no exponen resource-id**. El `value` autogenerado asume que el identificador logico coincide con el `testID`/`Semantics.identifier` definido en la app. Para Android nativo con resource-id namespaced (`<package>:id/<x>`) suele hacer falta declarar el `value` completo en `selectors.yaml`.

> El **override explicito en `selectors.yaml` siempre gana** sobre la resolucion automatica. Recomendacion: usar auto-resolucion durante prototipado y declarar selectors explicitos para suites estables y para todo lo que toque el CAVEAT de RN/TextInput.

---

## 8. Modo TypeScript avanzado

Para automation con logica (loops, condicionales, datos generados, aserciones complejas), TapFlow expone una API programatica. El YAML se **compila internamente a las MISMAS llamadas** que usa esta API: un YAML step equivale a una llamada del runtime. No hay dos motores; el YAML es azucar declarativa sobre el mismo runtime WebdriverIO.

### 8.1 Ejemplo: `tests/login.spec.ts`

```ts
import { test, mobile } from 'tapflow';

test('Login con credenciales validas', { tags: ['smoke', 'login'] }, async () => {
  await mobile.launchApp();

  await mobile.waitForVisible('login.email.input');
  await mobile.type('login.email.input', process.env.TAPFLOW_TEST_USER!);
  await mobile.type('login.password.input', process.env.TAPFLOW_TEST_PASS!, {
    hideKeyboardAfter: true,
  });

  await mobile.tap('login.submit.button');

  await mobile.waitForVisible('home.welcome.label', { timeout: 12_000 });
  await mobile.expectVisible('home.welcome.label');
  await mobile.expectText('home.welcome.label', { contains: 'Hola' });

  await mobile.screenshot('home-cargado');
});
```

### 8.2 Correspondencia YAML → TS

| YAML step                                  | Llamada TS equivalente |
|--------------------------------------------|------------------------|
| `tap: { target: login.submit.button }`     | `mobile.tap('login.submit.button')` |
| `type: { target: x, text: y }`             | `mobile.type('x', 'y')` |
| `waitForVisible: { target: x, timeout: t }`| `mobile.waitForVisible('x', { timeout: t })` |
| `assertVisible: { target: x }`             | `mobile.expectVisible('x')` |
| `assertText: { target: x, contains: y }`   | `mobile.expectText('x', { contains: 'y' })` |
| `screenshot: { name: n }`                  | `mobile.screenshot('n')` |

`mobile.*` recibe identificadores logicos y pasa por el **mismo selector-resolver**: la tabla de mapeo de la [seccion 6](#6-tabla-clave-mapeo-por-framework-y-plataforma) aplica identica en TS.

### 8.3 Cuando usar cada modo

| Caso de uso                                          | Modo recomendado |
|------------------------------------------------------|------------------|
| QA manual escribe/lee casos sin saber TS             | **YAML** |
| Smoke tests simples, lineales                        | **YAML** |
| Datos dinamicos, loops, condicionales                | **TypeScript** |
| Aserciones complejas / custom matchers               | **TypeScript** |
| Integracion con fixtures, setup/teardown elaborado   | **TypeScript** (Mocha) |

> El modo TypeScript avanzado puede apoyarse en Mocha/Cucumber para estructura de suites; el modo YAML usa el interprete propio. Ambos comparten runtime, selector-resolver y event bus.

---

## 9. Timeouts, retries y datos parametrizables

### 9.1 Resolucion de timeouts

La precedencia, de mayor a menor prioridad:

```text
parametro del paso (step.timeout)
  > spec.defaults.timeout
  > profile.timeouts.<categoria>  (en tapflow.config.yaml)
  > default global de TapFlow
```

| Categoria de timeout | Donde se define | Default sugerido (a validar) |
|----------------------|-----------------|------------------------------|
| Wait de visibilidad  | step / `defaults` / profile | 8000 ms |
| Lanzar app           | profile          | 30000 ms |
| Comando Appium       | profile          | 60000 ms |

### 9.2 Retries por step

- `retries` (numero) se puede definir en `spec.defaults.retries` o por paso. Reintenta SOLO ese paso ante fallo transitorio (elemento aun no renderizado, flake de gesto), con backoff corto.
- Default recomendado: `retries: 0` para aserciones (un assert que reintenta oculta bugs reales) y `retries: 1` para gestos/`tap` propensos a flake. La politica fina es configurable (a validar).

```yaml
steps:
  - tap:
      target: cart.checkout.button
      retries: 2          # reintenta el tap hasta 2 veces

  - assertText:
      target: order.total.label
      equals: "$42.00"
      retries: 0          # las aserciones NO se reintentan
```

### 9.3 Variables y datos parametrizables

Las variables se interpolan con sintaxis `${...}`:

| Sintaxis              | Fuente |
|-----------------------|--------|
| `${nombre}`           | `vars:` local del spec |
| `${env:VAR}`          | Variable de entorno (prefijo del proyecto `TAPFLOW_`) |
| `${vars:nombre}`      | Forma explicita equivalente a `${nombre}` |

```yaml
vars:
  base_user: qa-${env:TAPFLOW_RUN_ID}@acme.test

steps:
  - type: { target: login.email.input, text: ${base_user} }
  - type: { target: login.password.input, text: ${env:TAPFLOW_TEST_PASS} }
```

- La interpolacion ocurre en **tiempo de ejecucion**, justo antes de compilar el paso a la llamada del runtime.
- Si una variable referenciada no existe, el spec falla en validacion (fail-fast) con el nombre faltante. La validacion estructural del spec usa zod (ver [docs/10-config-referencia.md](10-config-referencia.md)).
- Para data-driven tables (mismo spec con N juegos de datos) se prevee un bloque `examples:` (a validar; no entra en el MVP).

---

## 10. Buenas practicas de selectores estables

1. **Un identificador logico por elemento interactuable**, con naming `pantalla.elemento.rol` consistente en toda la suite.
2. **Prefiere accessibility id / resource-id**; reserva XPath para ultimo recurso y documenta por que.
3. **Declara explicitamente** en `selectors.yaml` todo lo que toque el CAVEAT de RN + TextInput en Android (content-desc), en vez de confiar en la auto-resolucion.
4. **No uses textos de UI como selector** salvo en aserciones (`assertText`): el texto cambia con i18n y copy.
5. **El selector estable nace en la app.** La responsabilidad del dev (helper `testProps` para RN que por defecto emite SOLO `testID`, y `Semantics.identifier` para Flutter) se detalla en **[docs/06-testability-kit.md](06-testability-kit.md)**. Manten alineados los identificadores logicos de los specs con los `testID`/`Semantics.identifier` reales de la app.
6. **Evita el anti-patron `accessibilityLabel = testID`**: contamina lectores de pantalla. Separa automatizacion (testID) de accesibilidad (accessibilityLabel).

---

[Volver al indice](../README.md) | Relacionados: [docs/01-arquitectura.md](01-arquitectura.md) · [docs/06-testability-kit.md](06-testability-kit.md) · [docs/07-reportes-y-artefactos.md](07-reportes-y-artefactos.md)
