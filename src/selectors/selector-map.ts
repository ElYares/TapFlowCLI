import { existsSync, readFileSync } from "node:fs";

import { parse as parseYaml } from "yaml";
import { z } from "zod";

import { ConfigError } from "../core/config/config-loader.js";

/** Estrategias Appium validas (ver docs/05-specs-y-selectores.md seccion 5.1). */
export const strategySchema = z.enum([
  "accessibility id",
  "id",
  "-android uiautomator",
  "-ios predicate string",
  "-ios class chain",
  "class name",
  "xpath",
]);
export type Strategy = z.infer<typeof strategySchema>;

export interface Selector {
  strategy: Strategy;
  value: string;
}

const selectorSchema = z.object({ strategy: strategySchema, value: z.string().min(1) }).strict();

const entrySchema = z
  .object({
    android: selectorSchema.optional(),
    ios: selectorSchema.optional(),
    shared: selectorSchema.optional(),
  })
  .strict();

const mapSchema = z.record(z.string(), entrySchema);

export type SelectorEntry = z.infer<typeof entrySchema>;
export type SelectorMap = z.infer<typeof mapSchema>;

/**
 * Carga `selectors.yaml`. Devuelve un mapa vacio si el archivo no existe (la
 * resolucion automatica por framework cubre el caso sin overrides). Lanza
 * {@link ConfigError} si el YAML no parsea o no respeta el esquema.
 */
export function loadSelectorMap(path: string): SelectorMap {
  if (!existsSync(path)) return {};

  let data: unknown;
  try {
    data = parseYaml(readFileSync(path, "utf8"));
  } catch (err) {
    throw new ConfigError(`YAML invalido en ${path}: ${(err as Error).message}`);
  }

  const result = mapSchema.safeParse(data ?? {});
  if (!result.success) {
    const first = result.error.issues[0];
    throw new ConfigError(
      `selectors invalido en ${path}\n  ${first?.path.join(".")}: ${first?.message}`,
    );
  }
  return result.data;
}
