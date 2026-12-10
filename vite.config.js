import { defineConfig } from "vite";
import { readFileSync } from "node:fs";

export default defineConfig({
  base: "./",
  build: { target: "es2022" },
  plugins: [{
    name: "include-source-and-license-notices",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "NOTICE.md",
        source: readFileSync(new URL("./NOTICE.md", import.meta.url), "utf8"),
      });
    },
  }],
});
