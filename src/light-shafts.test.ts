import { describe, expect, it } from "vitest";
import { lightShaftsFor } from "./light-shafts";

describe("light shafts", () => {
  it("are off unless switched on", () => {
    expect(lightShaftsFor({ id: "trenches" }, false)).toBeUndefined();
  });
  it("only light the misty daytime maps", () => {
    expect(lightShaftsFor({ id: "trenches" }, true)).toBeDefined();
    expect(lightShaftsFor({ id: "spring-offensive" }, true)).toBeDefined();
    expect(lightShaftsFor({ id: "verdun" }, true)).toBeDefined();
    expect(lightShaftsFor({ id: "gallipoli" }, true)).toBeUndefined();
    expect(lightShaftsFor({ id: "night-raid", night: { sight: 20 } }, true)).toBeUndefined();
  });
  it("march at half resolution with a modest step count", () => {
    const s = lightShaftsFor({ id: "trenches" }, true)!;
    expect(s.scale).toBeLessThanOrEqual(0.5);
    expect(s.steps).toBeLessThanOrEqual(24);
  });
});
