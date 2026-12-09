import { test, expect } from "vitest";
import { canopyBirdAt, canopyBirdRules, type Crow } from "./sky-life";

test("birds break out of a falling crown, climb away from the fall and are gone in seconds", () => {
  const f = { x: 10, y: 9, z: -4, seconds: 100, seed: 7, away: 0 }, out: Crow = { x: 0, y: 0, z: 0, yaw: 0, flap: 0, flying: false, pitch: 0 };
  expect(canopyBirdAt(f, 0, 99.9, out)).toBeNull();
  for (let i = 0; i < canopyBirdRules.flock; i++) {
    const b = canopyBirdAt(f, i, 103, out)!;
    expect(b.flying).toBe(true);
    // Away from the fall (here +x), higher than the crown.
    expect(b.x).toBeGreaterThan(f.x + 10);
    expect(b.y).toBeGreaterThan(f.y + 5);
    expect(canopyBirdAt(f, i, 100 + canopyBirdRules.seconds + 1, out)).toBeNull();
  }
});
