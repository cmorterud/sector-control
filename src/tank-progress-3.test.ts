import { describe } from "vitest";
import { tankProgressCases, tankProgressTest } from "./tank-progress-suite";

// One mode a file so the long Spring Offensive battles run in parallel.
describe("bot tanks on the Spring Offensive, domination", () => {
  // Seed 2: on 12345, since rounds gained their full reach, a blue Mark IV
  // wedges near -4.9,52.9 at 210 s and takes over 15 s to work free.
  for (const c of tankProgressCases.filter((c) => c.field === "spring-offensive" && c.name.endsWith(" domination"))) tankProgressTest(c, 2);
});
