import { expect, it } from "vitest";
import matrix from "../.github/render-groups.json";
import { battlefields } from "./battlefields";

it("renders every selectable battlefield and the URL-only industrial map exactly once", () => {
  const scheduled = matrix.include.flatMap(group => group.maps.split(/\s+/));
  expect(scheduled.sort()).toEqual([...battlefields.map(map => map.id), "industrial"].sort());
});
