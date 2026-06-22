import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ConfigError } from "../config/config-loader.js";
import { loadSpec } from "./spec-loader.js";

function writeSpec(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), "tf-spec-"));
  const path = join(dir, "s.yaml");
  writeFileSync(path, content, "utf8");
  return path;
}

describe("loadSpec", () => {
  it("normaliza pasos cortos y con parametros", () => {
    const path = writeSpec(`
name: Login basico
tags: [smoke]
steps:
  - launchApp
  - waitForVisible: { target: login.email }
  - type: { target: login.email, text: "qa@x.dev" }
  - back
`);
    const spec = loadSpec(path);
    expect(spec.name).toBe("Login basico");
    expect(spec.tags).toEqual(["smoke"]);
    expect(spec.steps).toHaveLength(4);
    expect(spec.steps[0]).toMatchObject({ index: 1, action: "launchApp" });
    expect(spec.steps[1]).toMatchObject({ action: "waitForVisible", target: "login.email" });
    expect(spec.steps[2]?.params).toMatchObject({ text: "qa@x.dev" });
    expect(spec.steps[3]?.action).toBe("back");
  });

  it("rechaza accion desconocida", () => {
    const path = writeSpec(`name: x\nsteps:\n  - frobnicate: { target: a }\n`);
    expect(() => loadSpec(path)).toThrow(ConfigError);
  });

  it("rechaza step con multiples claves", () => {
    const path = writeSpec(`name: x\nsteps:\n  - tap: { target: a }\n    type: { target: b, text: c }\n`);
    expect(() => loadSpec(path)).toThrow(ConfigError);
  });

  it("rechaza assertText sin contains ni equals", () => {
    const path = writeSpec(`name: x\nsteps:\n  - assertText: { target: a }\n`);
    expect(() => loadSpec(path)).toThrow(ConfigError);
  });
});
