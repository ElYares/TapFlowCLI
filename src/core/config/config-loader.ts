import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

import { parse as parseYaml } from "yaml";
import { z } from "zod";

import { configSchema, type ResolvedProfile, type TapFlowConfig } from "./schema.js";

export const CONFIG_FILENAME = "tapflow.config.yaml";

/** Error de configuracion/entorno. La CLI lo traduce a exit code 2. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

/**
 * Busca tapflow.config.yaml. Precedencia: argumento explicito (--config) >
 * TAPFLOW_CONFIG > busqueda desde cwd hacia arriba. Devuelve la ruta absoluta
 * o null si no se encuentra.
 */
export function discoverConfigPath(explicit?: string, cwd = process.cwd()): string | null {
  const candidate = explicit ?? process.env["TAPFLOW_CONFIG"];
  if (candidate) {
    const abs = isAbsolute(candidate) ? candidate : resolve(cwd, candidate);
    return existsSync(abs) ? abs : null;
  }

  let dir = resolve(cwd);
  // Asciende hasta la raiz del filesystem buscando el archivo.
  for (;;) {
    const path = join(dir, CONFIG_FILENAME);
    if (existsSync(path)) return path;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Formatea los issues de zod en un mensaje legible (ver docs/10 seccion 5). */
function formatZodError(error: z.ZodError, configPath: string): string {
  const lines = error.issues.map((issue) => {
    const path = issue.path.join(".") || "(raiz)";
    return `  ${path}\n    ${issue.message}`;
  });
  const plural = error.issues.length === 1 ? "error" : "errores";
  return (
    `config invalida en ${configPath}\n\n${lines.join("\n")}\n\n` +
    `${error.issues.length} ${plural} de validacion. Corrige y vuelve a correr 'tf doctor'.`
  );
}

/**
 * Carga y valida la config desde una ruta concreta. Lanza {@link ConfigError}
 * con mensaje claro si el YAML no parsea o si zod falla.
 */
export function loadConfigFrom(configPath: string): TapFlowConfig {
  let raw: string;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch (err) {
    throw new ConfigError(`no se pudo leer ${configPath}: ${(err as Error).message}`);
  }

  let data: unknown;
  try {
    data = parseYaml(raw);
  } catch (err) {
    throw new ConfigError(`YAML invalido en ${configPath}: ${(err as Error).message}`);
  }

  const result = configSchema.safeParse(data ?? {});
  if (!result.success) {
    throw new ConfigError(formatZodError(result.error, configPath));
  }

  const config = result.data;
  validateProfileGraph(config, configPath);
  return config;
}

/**
 * Carga la config descubriendola desde cwd/--config/TAPFLOW_CONFIG.
 * Lanza {@link ConfigError} si no encuentra el archivo.
 */
export function loadConfig(explicit?: string, cwd = process.cwd()): TapFlowConfig {
  const path = discoverConfigPath(explicit, cwd);
  if (!path) {
    throw new ConfigError(
      `no se encontro ${CONFIG_FILENAME} (busque desde ${cwd} hacia arriba).\n` +
        `Crea uno con 'tf init' o apunta a otro con --config / TAPFLOW_CONFIG.`,
    );
  }
  return loadConfigFrom(path);
}

/** Verifica que `extends` y `defaultProfile` apunten a profiles existentes y sin ciclos. */
function validateProfileGraph(config: TapFlowConfig, configPath: string): void {
  const ids = Object.keys(config.profiles);

  for (const [id, profile] of Object.entries(config.profiles)) {
    if (profile.extends && !(profile.extends in config.profiles)) {
      const suggestion = closest(profile.extends, ids);
      throw new ConfigError(
        `config invalida en ${configPath}\n\n  profiles.${id}.extends\n    ` +
          `"${profile.extends}" no existe` +
          (suggestion ? ` (¿quisiste decir "${suggestion}"?)` : ""),
      );
    }
  }

  // Deteccion de ciclos en la cadena de herencia.
  for (const id of ids) {
    const seen = new Set<string>();
    let current: string | undefined = id;
    while (current) {
      if (seen.has(current)) {
        throw new ConfigError(
          `config invalida en ${configPath}\n\n  profiles.${id}.extends\n    ` +
            `ciclo de herencia detectado: ${[...seen, current].join(" -> ")}`,
        );
      }
      seen.add(current);
      current = config.profiles[current]?.extends;
    }
  }

  // defaultProfile, si se declara explicitamente, debe existir.
  const declared = config.project.defaultProfile;
  if (declared && !(declared in config.profiles)) {
    const suggestion = closest(declared, ids);
    throw new ConfigError(
      `config invalida en ${configPath}\n\n  project.defaultProfile\n    ` +
        `"${declared}" no existe` +
        (suggestion ? ` (¿quisiste decir "${suggestion}"?)` : ""),
    );
  }
}

/**
 * Resuelve el profile efectivo aplicando la cadena de `extends` (merge superficial
 * por campo, de la raiz hacia el hijo) y garantizando una `platform`.
 */
export function resolveProfile(config: TapFlowConfig, profileId: string): ResolvedProfile {
  const profile = config.profiles[profileId];
  if (!profile) {
    const suggestion = closest(profileId, Object.keys(config.profiles));
    throw new ConfigError(
      `el profile "${profileId}" no existe` +
        (suggestion ? ` (¿quisiste decir "${suggestion}"?)` : ""),
    );
  }

  // Construye la cadena raiz -> hijo y mergea.
  const chain: string[] = [];
  let current: string | undefined = profileId;
  const seen = new Set<string>();
  while (current) {
    if (seen.has(current)) break; // el ciclo ya se valido antes
    seen.add(current);
    chain.unshift(current);
    current = config.profiles[current]?.extends;
  }

  const merged: Record<string, unknown> = {};
  for (const id of chain) {
    const { extends: _extends, ...rest } = config.profiles[id] ?? {};
    Object.assign(merged, rest);
  }

  if (!merged["platform"]) {
    throw new ConfigError(
      `el profile "${profileId}" no resuelve una 'platform' (ni propia ni heredada via extends)`,
    );
  }

  return merged as ResolvedProfile;
}

/**
 * Resuelve el profile por defecto: el declarado en config, o el unico profile
 * si solo hay uno, o "default". Aplica el override TAPFLOW_PROFILE.
 */
export function defaultProfileId(config: TapFlowConfig): string {
  const fromEnv = process.env["TAPFLOW_PROFILE"];
  if (fromEnv) return fromEnv;
  if (config.project.defaultProfile) return config.project.defaultProfile;
  const ids = Object.keys(config.profiles);
  if (ids.length === 1) return ids[0] as string;
  return "default";
}

/** Distancia de edicion minima para sugerir el nombre mas cercano. */
function closest(value: string, candidates: string[]): string | undefined {
  let best: string | undefined;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = levenshtein(value, c);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  // Solo sugiere si esta razonablemente cerca.
  return best !== undefined && bestDist <= Math.max(2, Math.floor(value.length / 3))
    ? best
    : undefined;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => i);
  for (let j = 1; j <= n; j++) {
    let prev = dp[0] as number;
    dp[0] = j;
    for (let i = 1; i <= m; i++) {
      const tmp = dp[i] as number;
      dp[i] = Math.min(
        (dp[i] as number) + 1,
        (dp[i - 1] as number) + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      prev = tmp;
    }
  }
  return dp[m] as number;
}
