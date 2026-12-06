import { expect, it } from "vitest";
import matrix from "../.github/render-groups.json";
import { battlefields } from "./battlefields";

// A matrix entry is `<map>` (both scenarios in one job) or `<map>:overview` /
// `<map>:ground` (one scenario, so a long map's halves run in parallel jobs).
it("renders both scenarios of every selectable battlefield and the URL-only industrial map exactly once", () => {
  const scheduled = matrix.include
    .flatMap(group => group.maps.split(/\s+/))
    .flatMap(entry => entry.includes(":") ? [entry] : [`${entry}:overview`, `${entry}:ground`]);
  const expected = [...battlefields.map(map => map.id), "industrial"].flatMap(id => [`${id}:overview`, `${id}:ground`]);
  expect(scheduled.sort()).toEqual(expected.sort());
});

it("keeps the Armory check's Industrial map in one job, where its overview opens the briefing", () => {
  const entries = matrix.include.flatMap(group => group.maps.split(/\s+/));
  expect(entries.filter(entry => entry.startsWith("industrial"))).toEqual(["industrial"]);
});
