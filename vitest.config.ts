import { configDefaults, defineConfig } from "vitest/config";
import TimedSequencer from "./vitest.sequencer";

export default defineConfig({
  // Exercise the same engine invariants locally and on CI.
  resolve: { alias: [{ find: /^playcanvas$/, replacement: "playcanvas/debug" }] },
  test: {
    exclude: [...configDefaults.exclude, "tools/**/*.test.mjs"],
    setupFiles: ["./src/test-setup.ts"],
    // Balances CI shards by measured time and runs the longest files first.
    sequence: { sequencer: TimedSequencer },
    // Off by default; `npm run coverage` and CI turn it on. CI runs the suite in
    // shards, writes blob reports and merges them with `vitest --merge-reports`.
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/test-setup.ts", "src/**/*.d.ts"],
      reporter: ["text-summary", "json-summary", "html"],
      reportsDirectory: "playtest-artifacts/coverage",
    },
  },
});
