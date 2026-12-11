import { expect, test } from "vitest";
import { battlefields, battleModes } from "./battlefields";
import { Game, TestCollision, botSettingsFor } from "./simulation";

// The rollout switch: a map's `botBrain` is the brain both its sides start on.
// Flagging a map changes how the live game plays there, so this list is
// changed on purpose, with the map's scorecard in hand (docs/BOT_BRAIN.md).
const onHive: string[] = [];

test("every battlefield plays the brain the rollout list says, in every mode", () => {
  for (const field of battlefields)
    for (const mode of battleModes(field))
      expect([mode.map.id, mode.id, botSettingsFor(mode.map).brain]).toEqual([mode.map.id, mode.id, onHive.includes(field.id) ? "hive" : "legacy"]);
});

test("a flagged map starts both sides on the hive brain at every level, and a match can still say otherwise", () => {
  const verdun = battlefields.find((m) => m.id === "verdun")!;
  const map = { ...verdun, botBrain: "hive" as const };
  for (const level of ["recruit", "regular", "veteran"] as const) expect(botSettingsFor(map, level).brain).toBe("hive");
  for (const mode of battleModes(map)) expect([mode.id, botSettingsFor(mode.map).brain]).toEqual([mode.id, "hive"]);
  const options = { map, teamSize: 8, humanPlayerIds: [], ambientArtillery: false };
  const g = new Game(new TestCollision(map), true, 9000, 7, undefined, options);
  expect([g.settingsOf("blue").brain, g.settingsOf("red").brain]).toEqual(["hive", "hive"]);
  const mixed = new Game(new TestCollision(map), true, 9000, 7, undefined, { ...options, sideBrain: { red: "legacy" } });
  expect([mixed.settingsOf("blue").brain, mixed.settingsOf("red").brain]).toEqual(["hive", "legacy"]);
  const off = new Game(new TestCollision(map), true, 9000, 7, { brain: "legacy" }, options);
  expect(off.settingsOf("blue").brain).toBe("legacy");
});
