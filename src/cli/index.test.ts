import { describe, expect, it } from "vitest";

import { buildProgram } from "./index.js";

describe("buildProgram", () => {
  it("registra todos los comandos del MVP1", () => {
    const program = buildProgram();
    const names = program.commands.map((c) => c.name()).sort();
    expect(names).toEqual(
      [
        "clean",
        "devices",
        "doctor",
        "init",
        "inspect",
        "logs",
        "mirror",
        "report",
        "run",
        "watch",
      ].sort(),
    );
  });

  it("expone el binario como tapflow", () => {
    expect(buildProgram().name()).toBe("tapflow");
  });
});
