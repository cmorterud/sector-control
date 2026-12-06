import { describe } from "vitest";
import { tankProgressCases, tankProgressTest } from "./tank-progress-suite";

// One mode a file so the long Spring Offensive battles run in parallel.
describe("bot tanks on the Spring Offensive, ctf", () => {
  for (const c of tankProgressCases.filter((c) => c.field === "spring-offensive" && c.name.endsWith(" ctf"))) tankProgressTest(c);
});
