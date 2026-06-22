import { describe, expect, it } from "vitest";

import { resolveSelector, toWdioSelector } from "./selector-resolver.js";
import type { SelectorMap } from "./selector-map.js";

const map: SelectorMap = {
  "login.email.input": {
    android: { strategy: "id", value: "com.acme:id/email" },
    ios: { strategy: "accessibility id", value: "login.email.input" },
  },
  "login.submit.button": {
    shared: { strategy: "accessibility id", value: "login.submit.button" },
  },
};

describe("resolveSelector", () => {
  it("usa el override explicito por plataforma", () => {
    const s = resolveSelector("login.email.input", "android", "react-native", map);
    expect(s).toEqual({ strategy: "id", value: "com.acme:id/email", platform: "android" });
  });

  it("cae a 'shared' cuando no hay clave de plataforma", () => {
    const s = resolveSelector("login.submit.button", "ios", "react-native", map);
    expect(s.strategy).toBe("accessibility id");
    expect(s.value).toBe("login.submit.button");
  });

  it("resolucion automatica RN Android: primer candidato es resource-id (id)", () => {
    const s = resolveSelector("home.title.label", "android", "react-native", {});
    expect(s).toEqual({ strategy: "id", value: "home.title.label", platform: "android" });
  });

  it("resolucion automatica iOS: accessibility id", () => {
    const s = resolveSelector("home.title.label", "ios", "react-native", {});
    expect(s.strategy).toBe("accessibility id");
  });
});

describe("toWdioSelector", () => {
  it("usa la sintaxis de selector directo strategy:value", () => {
    expect(toWdioSelector({ strategy: "accessibility id", value: "x" })).toBe("accessibility id:x");
    expect(toWdioSelector({ strategy: "id", value: "com.acme:id/email" })).toBe("id:com.acme:id/email");
  });
});
