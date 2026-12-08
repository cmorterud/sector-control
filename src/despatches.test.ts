import { expect, it } from "vitest";
import { builtDespatches, despatchDay } from "./despatches";

it("dates a despatch the way a soldier would read it", () => {
  const now = new Date(2026, 11, 8, 15);
  expect(despatchDay("2026-12-08", now)).toBe("Today");
  expect(despatchDay("2026-12-07", now)).toBe("Yesterday");
  expect(despatchDay("2026-11-30", now)).toBe("30 November 2026");
  expect(despatchDay("bad", now)).toBe("bad");
});

it("shows no despatches in a build that has none", () => {
  expect(Array.isArray(builtDespatches())).toBe(true);
});
