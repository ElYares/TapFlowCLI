import { describe, expect, it } from "vitest";

import { ConfigError } from "./config-loader.js";
import { configSchema } from "./schema.js";
import { resolveProfile, defaultProfileId } from "./config-loader.js";
import type { TapFlowConfig } from "./schema.js";

function build(partial: unknown): TapFlowConfig {
  return configSchema.parse(partial);
}

describe("configSchema", () => {
  it("aplica defaults sobre una config minima", () => {
    const cfg = build({ project: { name: "demo" }, profiles: { a: { platform: "android" } } });
    expect(cfg.appium.port).toBe(4723);
    expect(cfg.observability.dashboard.port).toBe(4317);
    expect(cfg.artifacts.screenshots).toBe("on-fail");
    expect(cfg.project.framework).toBe("native");
  });

  it("falla si falta project.name", () => {
    const result = configSchema.safeParse({ profiles: {} });
    expect(result.success).toBe(false);
  });

  it("rechaza claves desconocidas (strict)", () => {
    const result = configSchema.safeParse({ project: { name: "x" }, bogus: 1 });
    expect(result.success).toBe(false);
  });
});

describe("resolveProfile", () => {
  const cfg = build({
    project: { name: "demo" },
    profiles: {
      "android-base": { platform: "android", automationName: "UiAutomator2", app: "base.apk" },
      "android-real": { extends: "android-base", deviceType: "real", app: "release.apk" },
    },
  });

  it("mergea la cadena de extends (gana el hijo)", () => {
    const p = resolveProfile(cfg, "android-real");
    expect(p.platform).toBe("android");
    expect(p.automationName).toBe("UiAutomator2"); // heredado
    expect(p.app).toBe("release.apk"); // override del hijo
    expect(p.deviceType).toBe("real");
  });

  it("lanza ConfigError si el profile no existe", () => {
    expect(() => resolveProfile(cfg, "nope")).toThrow(ConfigError);
  });
});

describe("defaultProfileId", () => {
  it("usa el unico profile si solo hay uno", () => {
    const cfg = build({ project: { name: "d" }, profiles: { solo: { platform: "android" } } });
    expect(defaultProfileId(cfg)).toBe("solo");
  });
  it("respeta project.defaultProfile", () => {
    const cfg = build({
      project: { name: "d", defaultProfile: "b" },
      profiles: { a: { platform: "android" }, b: { platform: "android" } },
    });
    expect(defaultProfileId(cfg)).toBe("b");
  });
});
