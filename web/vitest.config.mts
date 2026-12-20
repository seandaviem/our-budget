import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // `server-only` throws outside Next's server bundle; tests import server modules directly.
    alias: { "server-only": new URL("./src/test/empty.ts", import.meta.url).pathname },
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
