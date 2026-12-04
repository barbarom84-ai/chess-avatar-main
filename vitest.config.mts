import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", ".next/**", "e2e/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["lib/**/*.ts"],
      exclude: ["lib/**/*.test.ts", "lib/i18n/**"],
      // Floors at the current level so coverage cannot regress; raise them as tests are added.
      thresholds: {
        lines: 47,
        statements: 44,
        functions: 47,
        branches: 38,
      },
    },
  },
  resolve: {
    alias: {
      "@": rootDir,
    },
  },
});
