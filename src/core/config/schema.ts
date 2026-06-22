import { z } from "zod";

/**
 * Esquema zod de tapflow.config.yaml (ver docs/10-config-referencia.md).
 * Casi todo tiene default sensato; lo unico obligatorio es `project.name` y al
 * menos un profile con `platform` resoluble (propio o via `extends`).
 */

export const frameworkSchema = z.enum(["react-native", "flutter", "native"]);
export const reportFormatSchema = z.enum(["junit", "allure", "html", "json"]);
export const platformSchema = z.enum(["android", "ios"]);
export const mirrorModeSchema = z.enum(["scrcpy", "web", "screenshots"]);
export const screenshotPolicySchema = z.enum(["on-fail", "each-step", "off"]);
export const deviceTypeSchema = z.enum(["real", "emulator", "simulator"]);
export const appiumLogLevelSchema = z.enum(["error", "warn", "info", "debug"]);

export const projectSchema = z
  .object({
    name: z.string().min(1, "project.name es obligatorio"),
    framework: frameworkSchema.default("native"),
    defaultReport: reportFormatSchema.default("json"),
    // Sin default fijo: se resuelve al cargar (profile unico, o 'default').
    defaultProfile: z.string().optional(),
  })
  .strict();

export const appiumSchema = z
  .object({
    host: z.string().default("127.0.0.1"),
    port: z.number().int().positive().default(4723),
    basePath: z.string().default("/"),
    logLevel: appiumLogLevelSchema.default("info"),
    autoStart: z.boolean().default(true),
  })
  .strict()
  .default({});

export const observabilitySchema = z
  .object({
    mirror: z
      .object({
        enabled: z.boolean().default(true),
        mode: mirrorModeSchema.default("scrcpy"),
      })
      .strict()
      .default({}),
    dashboard: z
      .object({
        enabled: z.boolean().default(true),
        port: z.number().int().positive().default(4317),
        openBrowser: z.boolean().default(true),
      })
      .strict()
      .default({}),
  })
  .strict()
  .default({});

export const profileSchema = z
  .object({
    extends: z.string().optional(),
    platform: platformSchema.optional(),
    automationName: z.string().optional(),
    app: z.string().optional(),
    appPackage: z.string().optional(),
    appActivity: z.string().optional(),
    udid: z.string().optional(),
    avd: z.string().optional(),
    deviceType: deviceTypeSchema.optional(),
    deviceName: z.string().optional(),
    autoGrantPermissions: z.boolean().optional(),
  })
  .strict();

export const artifactsSchema = z
  .object({
    dir: z.string().default("reports"),
    screenshots: screenshotPolicySchema.default("on-fail"),
    video: z.boolean().default(false),
    appiumLog: z.boolean().default(true),
    deviceLog: z.boolean().default(true),
    retention: z
      .object({
        maxRuns: z.number().int().nonnegative().default(20),
        maxAgeDays: z.number().int().nonnegative().default(14),
        keepVideosOnPass: z.boolean().default(false),
      })
      .strict()
      .default({}),
  })
  .strict()
  .default({});

export const reportersSchema = z
  .object({
    json: z.boolean().default(true),
    junit: z.boolean().default(true),
    allure: z.boolean().default(false),
    html: z.boolean().default(false),
  })
  .strict()
  .default({});

export const timeoutsSchema = z
  .object({
    step: z.number().int().positive().default(30000),
    implicit: z.number().int().nonnegative().default(0),
    session: z.number().int().positive().default(120000),
  })
  .strict()
  .default({});

export const configSchema = z
  .object({
    project: projectSchema,
    appium: appiumSchema,
    observability: observabilitySchema,
    profiles: z.record(z.string(), profileSchema).default({}),
    artifacts: artifactsSchema,
    reporters: reportersSchema,
    timeouts: timeoutsSchema,
    retries: z.number().int().nonnegative().default(0),
    env: z.record(z.string(), z.string()).default({}),
  })
  .strict();

/** Config tras validar y aplicar defaults (objeto totalmente normalizado). */
export type TapFlowConfig = z.infer<typeof configSchema>;
export type Profile = z.infer<typeof profileSchema>;
/** Profile efectivo: platform garantizada tras resolver `extends`. */
export type ResolvedProfile = Profile & { platform: z.infer<typeof platformSchema> };
