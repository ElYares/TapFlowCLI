# Testability kit (contrato con desarrollo)

*Guia practica de lo que una app necesita exponer para ser testeable de forma estable con TapFlow: identificadores estables por plataforma, helpers para React Native y Flutter, deep links, feature flags y un checklist de PR. Es un contrato entre QA y desarrollo.*

[Volver al indice](../README.md) · Relacionados: [05-specs-y-selectores.md](./05-specs-y-selectores.md) · [00-analisis-y-ajustes.md](./00-analisis-y-ajustes.md) · [04-comandos-cli.md](./04-comandos-cli.md)

---

## 1. Proposito: testabilidad como contrato

TapFlow es un runner observable agnostico del framework de la app. No inyecta codigo en tu app ni depende de su arbol interno: opera como **blackbox** sobre la capa de accesibilidad del sistema (UiAutomator2 en Android, XCUITest en iOS). Para que esto sea estable, la app debe exponer **identificadores estables** en cada elemento con el que QA necesita interactuar.

Esto convierte a la testabilidad en un **contrato** explicito entre QA y desarrollo, no en un esfuerzo de QA aislado:

- **Desarrollo** garantiza que cada elemento interactuable tenga un identificador estable, que ese identificador no cambie por idioma ni por A/B test, y que existan builds reproducibles con permisos autoaceptables.
- **QA (TapFlow)** se compromete a usar esos identificadores como selector primario, a no depender de texto visible ni de XPath fragil, y a documentar en `selectors.yaml` la resolucion por plataforma.

> El antipatron clasico es que QA "adivine" selectores por XPath sobre una jerarquia que cambia en cada refactor de UI. El kit elimina esa fragilidad poniendo la responsabilidad del identificador estable en el codigo de la app, donde vive el cambio.

La resolucion final de cada identificador a una estrategia Appium concreta (`accessibility id`, `id`/resource-id, `-android uiautomator`, etc.) se documenta en [05-specs-y-selectores.md](./05-specs-y-selectores.md). Este documento cubre **que debe poner desarrollo en el codigo**.

---

## 2. La lista del contrato

Cada punto es verificable en revision de codigo. Estos son los compromisos:

| # | Compromiso | Por que importa |
|---|------------|-----------------|
| 1 | Todo elemento testeable tiene un **identificador estable** (`testID` en RN, `Semantics.identifier` en Flutter, `resourceId`/`accessibilityIdentifier` en nativo). | Es el selector primario de TapFlow. Sin esto, solo queda XPath fragil. |
| 2 | Los IDs **no cambian por idioma** ni por localizacion. | Un selector basado en texto traducido se rompe al cambiar `locale`. |
| 3 | **No usar texto visible** como selector primario. | El copy cambia por marketing, i18n o A/B testing sin avisar a QA. |
| 4 | **Evitar XPath** profundo basado en jerarquia. | Cualquier refactor de layout (un `View` extra) rompe el XPath. |
| 5 | Existen **builds QA** con logs verbosos accesibles via `adb logcat` / app logs. | El dashboard de TapFlow streamea esos logs en vivo (ver [03-observabilidad-mirror-dashboard.md](./03-observabilidad-mirror-dashboard.md)). |
| 6 | **APK/IPA reproducibles** y versionados (mismo commit -> mismo artefacto). | QA debe poder fijar exactamente que build se probo en cada corrida. |
| 7 | **Permisos autoaceptables** en builds QA (camara, ubicacion, notificaciones). | Evita que dialogos de SO bloqueen la automatizacion. Ver nota mas abajo. |
| 8 | **Deep links** definidos para navegar directo a pantallas clave. | Acortan los specs y evitan recorrer flujos largos solo para llegar a una pantalla. |
| 9 | **Datos de prueba estables** (usuarios seed, fixtures, modo demo). | Un test que depende de datos cambiantes es no-determinista. |
| 10 | **Feature flags** controlables desde fuera (env, deep link o config). | Permite probar variantes sin recompilar y aislar el estado bajo prueba. |

### Nota sobre permisos autoaceptables

UiAutomator2 puede autoaceptar dialogos de permisos con la capability `autoGrantPermissions: true` (definida en el perfil del dispositivo, ver [10-config-referencia.md](./10-config-referencia.md)). Esto cubre los permisos estandar de Android. Pero **dialogos custom** de la app (onboarding, "acepta terminos") no son permisos del SO: para esos, desarrollo debe darles un `testID` o exponer un feature flag que los salte en builds QA.

---

## 3. Convencion de nombres

Formato recomendado: **`pantalla.elemento.accion`** en minusculas, separado por puntos. Es legible, ordenable y diagnostico (al fallar un step se sabe la pantalla de inmediato).

```text
<pantalla>.<elemento>[.<tipo|accion>]
```

Ejemplos:

| Identificador | Significado |
|---------------|-------------|
| `login.email.input` | Campo de email en la pantalla de login |
| `login.password.input` | Campo de password en login |
| `login.submit.button` | Boton de enviar login |
| `login.error.banner` | Banner de error en login |
| `home.title` | Titulo de la pantalla home (elemento de solo lectura, sin accion) |
| `home.search.input` | Buscador en home |
| `cart.checkout.button` | Boton de checkout en el carrito |
| `settings.logout.button` | Boton de logout en ajustes |

Reglas:

- **Minusculas y puntos**: sin camelCase, sin espacios. Compatible con resource-id de Android y con `accessibility id`.
- **Estable, no descriptivo del estado**: `login.submit.button`, no `login.submit.button.disabled`. El estado se asserta aparte, no se codifica en el id.
- **Unico por pantalla** como minimo; idealmente unico en toda la app para permitir busquedas globales.
- **El `.accion`/`.tipo` es opcional** para elementos de solo lectura (`home.title`).

---

## 4. React Native — helper `testProps` (CORREGIDO)

### El antipatron a evitar

El plan original proponia un helper que seteaba `accessibilityLabel = testID`. **Esto es un antipatron** (HECHOS VERIFICADOS): `testID` y `accessibilityLabel` son propiedades **separadas con proposito distinto**:

- `testID`: identificador para **automatizacion** (QA, TapFlow). Invisible para el usuario.
- `accessibilityLabel`: texto que **anuncia un lector de pantalla** (TalkBack/VoiceOver) al usuario con discapacidad visual.

Igualarlos contamina la accesibilidad real: TalkBack leeria `"login.submit.button"` en voz alta, una experiencia rota para el usuario. **Por defecto, el helper debe poner SOLO `testID`.**

### Helper recomendado: solo `testID` por defecto

```ts
// src/testing/testProps.ts

const isTestBuild = process.env.TAPFLOW_TESTABLE === '1' || __DEV__;

/**
 * Pone SOLO testID. NO toca accessibilityLabel (antipatron).
 * En builds de produccion sin TAPFLOW_TESTABLE puedes devolver {} para no emitir ids.
 */
export function testProps(id: string) {
  if (!isTestBuild) return {};
  return { testID: id };
}
```

Uso:

```tsx
import { testProps } from '../testing/testProps';

<Pressable {...testProps('login.submit.button')} onPress={onSubmit}>
  <Text>Entrar</Text>
</Pressable>
```

### Variante separada para accesibilidad real

Cuando de verdad quieras anunciar algo a un lector de pantalla, **declaralo explicitamente** con un helper distinto. El label es texto humano, no el id:

```ts
/**
 * Usar SOLO cuando quieres que un lector de pantalla anuncie 'label'.
 * 'label' es texto humano (idealmente i18n), nunca el testID.
 */
export function a11yProps(id: string, label: string) {
  return {
    ...testProps(id),
    accessible: true,
    accessibilityLabel: label,
  };
}
```

```tsx
<Pressable {...a11yProps('login.submit.button', t('login.submit'))} onPress={onSubmit}>
  <Text>{t('login.submit')}</Text>
</Pressable>
```

### CAVEAT Android: `TextInput` no expone `resource-id`

Punto critico de los HECHOS VERIFICADOS, **la resolucion de selectores debe ser por plataforma**:

- En **iOS**, `testID` -> `accessibilityIdentifier`. La estrategia Appium `accessibility id` funciona uniformemente.
- En **Android**, el mapeo **NO es uniforme**:
  - Desde RN 0.64, `testID` se expone como **resource-id** para `View`, `Text`, `Button` -> estrategia Appium `id`.
  - **PERO NO para `TextInput`** (y otros componentes), donde `testID` no llega a `resource-id`. Para esos hace falta `content-desc` u otra estrategia.

> No asumas nunca `accessibility id` para ambas plataformas. TapFlow resuelve esto por plataforma en `selectors.yaml` (ver [05-specs-y-selectores.md](./05-specs-y-selectores.md)).

**Workaround para `TextInput` en Android.** Donde necesites un selector estable sobre un `TextInput`, expon adicionalmente `accessibilityLabel` para que aterrice como `content-desc` (resoluble via `accessibility id`, que mapea a content-desc). Como esto sí afecta accesibilidad, usa un texto humano significativo, o un helper especifico de input que separe ambos canales:

```ts
import { Platform } from 'react-native';

/**
 * Inputs en Android no exponen testID como resource-id.
 * Adjuntamos content-desc SOLO en Android para tener un selector estable.
 * El 'a11yLabel' es texto humano para el lector de pantalla.
 */
export function inputTestProps(id: string, a11yLabel: string) {
  const base = testProps(id); // testID para iOS y para depuracion
  if (Platform.OS === 'android') {
    return {
      ...base,
      accessible: true,
      accessibilityLabel: a11yLabel, // -> content-desc en Android
    };
  }
  return base;
}
```

```tsx
<TextInput
  {...inputTestProps('login.email.input', t('login.email.a11y'))}
  placeholder={t('login.email.placeholder')}
/>
```

Alternativa avanzada (a validar segun version de RN/New Architecture): prefijar el id con el package para evitar colisiones de resource-id entre librerias. En la mayoria de casos el `content-desc` cubre la necesidad sin tocar prefijos.

---

## 5. Flutter — helper `qaKey` con `Semantics(identifier:)`

Desde **Flutter 3.19**, `Semantics.identifier` (HECHOS VERIFICADOS) mapea a:

- **Android**: `resource-id` (via `AccessibilityNodeInfo.setViewIdResourceName`) -> estrategia Appium `id`.
- **iOS**: `accessibilityIdentifier` -> estrategia Appium `accessibility id`.
- **Web**: atributo `flt-semantics-identifier`.

Crucialmente, esto permite **testing blackbox contra builds release** con UiAutomator2/XCUITest, sin depender del arbol interno de Flutter ni de drivers profundos.

A diferencia de RN, `identifier` es un canal **dedicado a identificacion** y separado de `label` (el texto que lee el lector de pantalla), asi que no arrastra el antipatron de RN: no contamina la accesibilidad.

### Helper recomendado

```dart
// lib/testing/qa_key.dart
import 'package:flutter/widgets.dart';

/// Envuelve [child] con un identificador estable de accesibilidad.
/// 'identifier' es para automatizacion; no afecta el label del lector de pantalla.
Widget qaKey(String id, Widget child) {
  return Semantics(
    identifier: id,
    // NO seteamos 'label' aqui: el label semantico se declara aparte si hace falta.
    child: child,
  );
}
```

Uso:

```dart
qaKey(
  'login.submit.button',
  ElevatedButton(
    onPressed: _submit,
    child: Text(context.l10n.loginSubmit),
  ),
);
```

Para campos de texto el mismo patron aplica y, a diferencia de RN, **funciona uniforme** porque `identifier` aterriza en `resource-id`:

```dart
qaKey(
  'login.email.input',
  TextField(decoration: InputDecoration(hintText: context.l10n.emailHint)),
);
```

### Blackbox vs acceso profundo al arbol Flutter

El MVP de TapFlow es **blackbox con UiAutomator2 + `Semantics.identifier`**: cubre tap, type, waitForVisible y assertText sobre builds release sin instrumentar la app.

Solo si necesitas **acceso profundo al arbol de widgets** (leer estado interno, esperar a frames de Flutter, gestos especificos del engine), recurre a un driver Flutter dedicado. En ese caso (HECHOS VERIFICADOS):

- **Preferir `appium-flutter-integration-driver`** (AppiumTestDistribution): usa `integration_test`, maneja dialogos de permisos, context switching y gestos. Es la opcion a futuro.
- **Evitar `appium-flutter-driver`** (org appium) legacy: esta construido sobre `flutter_test`/`flutter_driver` SDK, que esta **deprecado**.

> Recomendacion: empezar blackbox. Subir al integration-driver solo cuando un caso concreto lo exija, no por defecto.

---

## 6. Nativo (Android / iOS)

Para apps nativas usa los identificadores estandar de cada plataforma, sin helpers extra:

- **Android (Views / Compose)**: asigna `resource-id`.
  - XML: `android:id="@+id/login_submit_button"` (resource-id sera `<package>:id/login_submit_button`).
  - Jetpack Compose: `Modifier.testTag("login.submit.button")` **mas** `Modifier.semantics { testTagsAsResourceId = true }` en el arbol raiz, para que el `testTag` aterrice como `resource-id` visible por UiAutomator2.
- **iOS (UIKit / SwiftUI)**: asigna `accessibilityIdentifier`.
  - UIKit: `button.accessibilityIdentifier = "login.submit.button"`.
  - SwiftUI: `.accessibilityIdentifier("login.submit.button")`.

La convencion de nombres de la seccion 3 aplica igual. En Android, ten en cuenta que el id XML clasico no acepta puntos; usa guion bajo (`login_submit_button`) o `testTag` con Compose si quieres mantener la notacion con puntos.

---

## 7. Deep links, feature flags y datos de prueba

### Deep links

Un deep link permite saltar directo a una pantalla sin recorrer el flujo completo (login -> home -> categoria -> producto). Esto **acorta y estabiliza** los specs: menos pasos = menos puntos de fallo y corridas mas rapidas.

Desarrollo debe definir y documentar deep links para las pantallas clave:

```text
myapp://product/123
myapp://cart
myapp://settings/account
```

Uso en un spec YAML de TapFlow (sintaxis completa en [05-specs-y-selectores.md](./05-specs-y-selectores.md)):

```yaml
name: "Checkout desde producto"
steps:
  - launchApp
  - deepLink: "myapp://product/123"   # salta directo, sin navegar a mano
  - waitForVisible: product.addToCart.button
  - tap: product.addToCart.button
  - deepLink: "myapp://cart"
  - waitForVisible: cart.checkout.button
  - tap: cart.checkout.button
```

> El step `deepLink` se resuelve via la capacidad de Appium de abrir URLs/intents en el dispositivo. Requiere que el deep link este registrado en el manifest/Info.plist de la app.

### Feature flags

Los feature flags deben ser **controlables desde fuera** del binario (env var, deep link de configuracion, o endpoint de config), no hardcodeados. Esto permite:

- Probar la variante A y la variante B sin recompilar.
- Saltar onboarding/paywalls en builds QA.
- Aislar el estado bajo prueba (desactivar animaciones, mocks de red).

Patron recomendado: leer flags de `TAPFLOW_*` o de un deep link al arrancar en builds QA. Ejemplo:

```text
myapp://qa/flags?onboarding=off&payments=mock
```

### Datos de prueba estables

Un test no-determinista por datos cambiantes es ruido puro. Compromisos:

- **Usuarios seed** conocidos (`qa.user@example.com` con credenciales fijas en el entorno QA).
- **Modo demo / fixtures** que devuelvan datos deterministas (mismo catalogo, mismos precios).
- Evitar depender de datos que el backend de produccion puede cambiar.

---

## 8. Checklist de PR para desarrollo

Plantilla lista para pegar en `.github/PULL_REQUEST_TEMPLATE.md` o en la descripcion del PR:

```markdown
### Testabilidad (TapFlow)
- [ ] Cada elemento interactuable nuevo tiene identificador estable
      (testID / Semantics.identifier / resourceId / accessibilityIdentifier).
- [ ] IDs siguen la convencion `pantalla.elemento.accion` y NO dependen del idioma.
- [ ] NO se usa texto visible ni XPath como selector primario.
- [ ] RN: se uso `testProps` (solo testID). NO se igualo accessibilityLabel = testID.
- [ ] RN Android: los TextInput nuevos exponen content-desc (helper `inputTestProps`).
- [ ] Flutter: se uso `qaKey(Semantics.identifier)`, sin pisar el label de accesibilidad.
- [ ] Accesibilidad real (accessibilityLabel/Semantics.label) usa texto humano, no el id.
- [ ] Pantallas nuevas relevantes tienen deep link documentado.
- [ ] Feature flags nuevos son controlables desde fuera (env / deep link / config).
- [ ] Existen datos seed / modo demo para los flujos afectados.
- [ ] El build QA autoacepta permisos del SO o expone flag para saltarlos.
```

---

## 9. Tabla resumen por framework

| Framework | Que poner en el codigo | Estrategia Appium que resuelve TapFlow | Caveats |
|-----------|------------------------|----------------------------------------|---------|
| **React Native — iOS** | `testID` (helper `testProps`) | `accessibility id` | `testID` -> `accessibilityIdentifier`. Uniforme. |
| **React Native — Android (View/Text/Button)** | `testID` (helper `testProps`) | `id` (resource-id) | Desde RN 0.64. NO igualar `accessibilityLabel = testID`. |
| **React Native — Android (TextInput)** | `accessibilityLabel` adicional (helper `inputTestProps`) | `accessibility id` (mapea a content-desc) | `testID` **no** llega a resource-id en TextInput. Resolucion por plataforma obligatoria. |
| **Flutter (Android)** | `Semantics(identifier:)` (helper `qaKey`) | `id` (resource-id) | Requiere Flutter >= 3.19. Funciona en release. |
| **Flutter (iOS)** | `Semantics(identifier:)` (helper `qaKey`) | `accessibility id` | Flutter >= 3.19. Para acceso profundo: `appium-flutter-integration-driver` (no el legacy). |
| **Nativo Android (Views)** | `android:id` / resource-id | `id` (resource-id) | XML no admite puntos; usar guion bajo. |
| **Nativo Android (Compose)** | `Modifier.testTag` + `testTagsAsResourceId = true` | `id` (resource-id) | Sin el flag, el `testTag` no es visible para UiAutomator2. |
| **Nativo iOS** | `accessibilityIdentifier` | `accessibility id` | Uniforme. |

---

## 10. Que sigue

- La traduccion de cada identificador a estrategia + valor por plataforma vive en `selectors.yaml`: ver [05-specs-y-selectores.md](./05-specs-y-selectores.md).
- Los flujos de pasos que consumen estos identificadores y deep links: tambien en [05-specs-y-selectores.md](./05-specs-y-selectores.md).
- El roadmap que prioriza el kit de testabilidad como uno de los MVP: [08-roadmap-mvp.md](./08-roadmap-mvp.md).

[Volver al indice](../README.md)
