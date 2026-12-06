// Refreshes tools/test-timings.json (seconds per test file) from a Vitest JSON
// report. vitest.sequencer.ts uses it to balance CI shards by measured time.
// Run with `npm run test:timings` after adding or slowing down big test files.
import { readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";

const report = JSON.parse(readFileSync(process.argv[2], "utf8"));
const timings = Object.fromEntries(report.testResults
  .map(file => [relative(process.cwd(), file.name).split("\\").join("/"), Math.round((file.endTime - file.startTime) / 100) / 10])
  .sort(([a], [b]) => a < b ? -1 : 1));
writeFileSync(new URL("./test-timings.json", import.meta.url), JSON.stringify(timings, null, 2) + "\n");
console.log(`Timed ${Object.keys(timings).length} test files.`);
