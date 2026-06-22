import { describe, expect, it } from "vitest";

import { isAppium3, isSupportedNode, isSupportedNpm, parseVersion } from "./version.js";

describe("parseVersion", () => {
  it("parsea con y sin prefijo v", () => {
    expect(parseVersion("v22.14.0")).toEqual([22, 14, 0]);
    expect(parseVersion("3.0.1")).toEqual([3, 0, 1]);
  });
  it("devuelve null si no parsea", () => {
    expect(parseVersion("nope")).toBeNull();
  });
});

describe("isSupportedNode", () => {
  it("acepta el rango de Appium 3", () => {
    expect(isSupportedNode("v20.19.0")).toBe(true);
    expect(isSupportedNode("v22.12.0")).toBe(true);
    expect(isSupportedNode("v24.16.0")).toBe(true);
  });
  it("rechaza fuera de rango", () => {
    expect(isSupportedNode("v20.18.0")).toBe(false);
    expect(isSupportedNode("v22.11.0")).toBe(false);
    expect(isSupportedNode("v21.0.0")).toBe(false);
    expect(isSupportedNode("v18.0.0")).toBe(false);
  });
});

describe("isSupportedNpm / isAppium3", () => {
  it("npm >= 10", () => {
    expect(isSupportedNpm("10.0.0")).toBe(true);
    expect(isSupportedNpm("9.9.9")).toBe(false);
  });
  it("appium 3.x", () => {
    expect(isAppium3("3.0.1")).toBe(true);
    expect(isAppium3("2.11.0")).toBe(false);
  });
});
