import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    lib: {
      entry: resolve(import.meta.dirname, "src/index.ts"),
      name: "typoAnimation",
      fileName: "typo-animation",
      formats: ["es", "umd"]
    },
    sourcemap: true
  }
});
