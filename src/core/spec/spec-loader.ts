import { existsSync, readFileSync } from "node:fs";
import { basename, extname } from "node:path";

import { parse as parseYaml } from "yaml";
import { z } from "zod";

import { ConfigError } from "../config/config-loader.js";
import {
  ACTION_SCHEMAS,
  isKnownAction,
  type ActionName,
  type NormalizedStep,
  type ParsedSpec,
  specDefaultsSchema,
} from "./schema.js";

const rawSpecSchema = z
  .object({
    name: z.string().min(1, "el spec requiere 'name'"),
    tags: z.array(z.string()).default([]),
    vars: z.record(z.string(), z.string()).optional(),
    defaults: specDefaultsSchema.optional(),
    steps: z.array(z.unknown()).min(1, "el spec requiere al menos un step"),
  })
  .strict();

/** Nombre logico del spec (sin extension) para reportes y carpeta de corrida. */
export function specName(path: string): string {
  return basename(path, extname(path));
}

/**
 * Carga y valida un spec YAML, normalizando cada paso a {@link NormalizedStep}.
 * Cada step es un mapa con UNA sola clave (la accion) o un string (accion sin
 * parametros). Lanza {@link ConfigError} con mensaje claro ante cualquier fallo.
 */
export function loadSpec(path: string): ParsedSpec {
  if (!existsSync(path)) {
    throw new ConfigError(`spec no encontrado: ${path}`);
  }

  let data: unknown;
  try {
    data = parseYaml(readFileSync(path, "utf8"));
  } catch (err) {
    throw new ConfigError(`YAML invalido en ${path}: ${(err as Error).message}`);
  }

  const parsed = rawSpecSchema.safeParse(data);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ConfigError(`spec invalido en ${path}\n  ${first?.path.join(".")}: ${first?.message}`);
  }

  const steps = parsed.data.steps.map((raw, i) => normalizeStep(raw, i + 1, path));

  return {
    name: parsed.data.name,
    tags: parsed.data.tags,
    defaults: parsed.data.defaults ?? {},
    steps,
  };
}

/** Normaliza un step crudo (`- back` | `- tap: {target: x}`) a NormalizedStep validado. */
function normalizeStep(raw: unknown, index: number, path: string): NormalizedStep {
  // Forma corta: `- back` (string).
  if (typeof raw === "string") {
    return buildStep(raw, {}, index, path);
  }

  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const keys = Object.keys(raw as Record<string, unknown>);
    if (keys.length !== 1) {
      throw new ConfigError(
        `spec invalido en ${path}\n  step ${index}: cada paso debe tener UNA sola clave de accion (encontradas: ${keys.join(", ") || "ninguna"})`,
      );
    }
    const action = keys[0] as string;
    const params = (raw as Record<string, unknown>)[action] ?? {};
    return buildStep(action, params, index, path);
  }

  throw new ConfigError(`spec invalido en ${path}\n  step ${index}: formato de paso no reconocido`);
}

function buildStep(
  action: string,
  rawParams: unknown,
  index: number,
  path: string,
): NormalizedStep {
  if (!isKnownAction(action)) {
    throw new ConfigError(
      `spec invalido en ${path}\n  step ${index}: accion desconocida "${action}".\n  Acciones validas: ${Object.keys(ACTION_SCHEMAS).join(", ")}`,
    );
  }

  const schema = ACTION_SCHEMAS[action as ActionName];
  const result = schema.safeParse(rawParams ?? {});
  if (!result.success) {
    const first = result.error.issues[0];
    throw new ConfigError(
      `spec invalido en ${path}\n  step ${index} (${action}): ${first?.path.join(".") || ""} ${first?.message}`.trim(),
    );
  }

  const params = result.data as Record<string, unknown>;
  const target = typeof params["target"] === "string" ? (params["target"] as string) : undefined;
  return { index, action: action as ActionName, params, ...(target ? { target } : {}) };
}
