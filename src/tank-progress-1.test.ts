import { describe } from "vitest";
import { tankProgressCases, tankProgressTest } from "./tank-progress-suite";

describe("bot tanks on Ypres", () => {
  for (const c of tankProgressCases.filter((c) => c.field !== "spring-offensive")) tankProgressTest(c);
});
