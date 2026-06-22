import { ConfigError } from "../core/config/config-loader.js";
import type { Framework } from "../core/scaffold.js";
import type { Selector, SelectorMap, Strategy } from "./selector-map.js";

export type Platform = "android" | "ios";

/** Selector resuelto con la plataforma para la que se resolvio (va a run.json). */
export interface ResolvedSelector extends Selector {
  platform: Platform;
}

/**
 * Orden de estrategias intentadas en la resolucion automatica, por framework y
 * plataforma (ver docs/05 seccion 7.1). En Android RN el primer intento es
 * resource-id (View/Text/Button) con accessibility id como fallback correcto
 * para TextInput (CAVEAT verificado).
 */
const AUTO_ORDER: Record<Framework, Record<Platform, Strategy[]>> = {
  "react-native": {
    ios: ["accessibility id"],
    android: ["id", "accessibility id"],
  },
  flutter: {
    ios: ["accessibility id"],
    android: ["id", "accessibility id"],
  },
  native: {
    ios: ["accessibility id"],
    android: ["id", "accessibility id"],
  },
};

/**
 * Resuelve un identificador logico a un selector concreto para la plataforma
 * activa. El override explicito en selectors.yaml SIEMPRE gana; si no hay
 * entrada, cae a resolucion automatica usando el framework del proyecto.
 *
 * La resolucion automatica devuelve la PRIMERA estrategia candidata (el value
 * autogenerado asume que el id logico coincide con testID/Semantics.identifier).
 * El intento secuencial real contra el arbol vive en el runner.
 */
export function resolveSelector(
  logicalId: string,
  platform: Platform,
  framework: Framework,
  map: SelectorMap,
): ResolvedSelector {
  // 1. Override explicito (plataforma > shared).
  const entry = map[logicalId];
  if (entry) {
    const sel = entry[platform] ?? entry.shared;
    if (sel) return { ...sel, platform };
  }

  // 2. Resolucion automatica: el id logico ES el value; primera estrategia candidata.
  const candidates = candidateStrategies(platform, framework);
  const first = candidates[0];
  if (first) return { strategy: first, value: logicalId, platform };

  throw new ConfigError(
    `Selector "${logicalId}" no resoluble para platform=${platform} (framework=${framework})`,
  );
}

/** Lista ordenada de estrategias candidatas para resolucion automatica. */
export function candidateStrategies(platform: Platform, framework: Framework): Strategy[] {
  return AUTO_ORDER[framework][platform];
}

/** Convierte un selector a la sintaxis de selector directo de WebdriverIO: `strategy:value`. */
export function toWdioSelector(sel: Selector): string {
  return `${sel.strategy}:${sel.value}`;
}
