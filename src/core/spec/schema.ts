import { z } from "zod";

/**
 * Esquemas de parametros por accion del catalogo de specs (ver docs/05 seccion 3).
 * Subconjunto MVP1: ciclo de vida, esperas, interaccion basica, aserciones y screenshot.
 */
export const ACTION_SCHEMAS = {
  launchApp: z.object({ appId: z.string().optional() }).strict(),
  terminateApp: z.object({ appId: z.string().optional() }).strict(),
  waitForVisible: z.object({ target: z.string(), timeout: z.number().int().positive().optional() }).strict(),
  waitForGone: z.object({ target: z.string(), timeout: z.number().int().positive().optional() }).strict(),
  wait: z.object({ ms: z.number().int().nonnegative() }).strict(),
  tap: z.object({ target: z.string(), retries: z.number().int().nonnegative().optional() }).strict(),
  type: z
    .object({ target: z.string(), text: z.string(), hideKeyboardAfter: z.boolean().optional() })
    .strict(),
  clearText: z.object({ target: z.string() }).strict(),
  back: z.object({}).strict(),
  hideKeyboard: z.object({}).strict(),
  assertVisible: z.object({ target: z.string(), timeout: z.number().int().positive().optional() }).strict(),
  assertNotVisible: z.object({ target: z.string() }).strict(),
  assertText: z
    .object({ target: z.string(), contains: z.string().optional(), equals: z.string().optional() })
    .strict()
    .refine((v) => v.contains !== undefined || v.equals !== undefined, {
      message: "assertText requiere 'contains' o 'equals'",
    }),
  screenshot: z.object({ name: z.string().optional() }).strict(),
} as const;

export type ActionName = keyof typeof ACTION_SCHEMAS;

export const ACTION_NAMES = Object.keys(ACTION_SCHEMAS) as ActionName[];

export function isKnownAction(name: string): name is ActionName {
  return name in ACTION_SCHEMAS;
}

export const specDefaultsSchema = z
  .object({
    timeout: z.number().int().positive().optional(),
    retries: z.number().int().nonnegative().optional(),
  })
  .strict();

/** Paso normalizado: una accion con sus parametros ya validados. */
export interface NormalizedStep {
  index: number;
  action: ActionName;
  /** Identificador logico del elemento, si la accion lo lleva. */
  target?: string;
  params: Record<string, unknown>;
}

export interface ParsedSpec {
  name: string;
  tags: string[];
  defaults: { timeout?: number; retries?: number };
  steps: NormalizedStep[];
}
