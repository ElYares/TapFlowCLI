import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node20",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  // Shebang para que el binario sea ejecutable directamente.
  banner: { js: "#!/usr/bin/env node" },
});
