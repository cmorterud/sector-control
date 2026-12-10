import assert from "node:assert/strict";
import test from "node:test";
import { markdown, summarize } from "./bot-scorecard-report.mjs";

const side = (over = {}) => ({ shots: 100, aimedShots: 60, bulletHits: 5, aimedHits: 3, hitsPerShot: 0.05, hitsPerAimedShot: 0.05, kills: 10, deaths: 12, killKinds: {}, killRangeMedian: 20, flankOrRearKillShare: 0.3, squadSpread: 25, stalledShare: 0.05, ...over });
const match = (blue, red, winner, over = {}) => ({
  map: "trenches", mode: "default", seed: 1, levels: { blue, red }, standIn: null, winner, seconds: 600, mixedFlagShare: 0.02, botsMsPerTick: 2,
  sides: { blue: side(), red: side() }, tracked: [], ...over,
});

test("a higher level's wins are pooled whichever side it took", () => {
  const s = summarize([
    match("veteran", "regular", "blue"),
    match("regular", "veteran", "red"),
    match("regular", "veteran", "blue"),
    match("veteran", "regular", null),
  ]);
  const row = s.ladder.find((r) => r.pair === "veteran v regular");
  assert.equal(row.matches, 4);
  assert.equal(row.higherAsBlue, 2);
  assert.equal(row.finished, 3);
  assert.equal(row.higherWins, 2);
  assert.equal(row.lowerWins, 1);
  assert.equal(row.higherWinShare, 0.67);
  assert.equal(row.winsInBand, true);
});

test("marksmanship, not all fire, is compared between the two levels of a pair", () => {
  // The veterans fire far more rounds at remembered positions, so fewer of all
  // their shots hit; of their aimed shots, more do.
  const sharp = { sides: { blue: side({ hitsPerShot: 0.03, hitsPerAimedShot: 0.09 }), red: side({ hitsPerShot: 0.05, hitsPerAimedShot: 0.05 }) } };
  const s = summarize([match("veteran", "regular", "blue", sharp)]);
  assert.equal(s.ladder[0].hitsRatio, 1.8);
  assert.equal(s.ladder[0].hitsWithinMark, false);
  assert.deepEqual([s.ladder[0].hitsPerShotHigher, s.ladder[0].hitsPerShotLower], [0.03, 0.05]);
  assert.equal(s.ladder[0].winsInBand, false);
});

test("matches with both sides at one level describe that level and the map's lean", () => {
  const s = summarize([match("regular", "regular", "blue"), match("regular", "regular", "red"), match("regular", "regular", "blue"), match("veteran", "regular", "blue")]);
  assert.equal(s.mirrors.length, 1);
  assert.deepEqual([s.mirrors[0].level, s.mirrors[0].matches, s.mirrors[0].blueWins, s.mirrors[0].redWins], ["regular", 3, 2, 1]);
  assert.equal(s.mirrors[0].hitsPerShot, 0.05);
  assert.equal(s.mirrors[0].aimedShare, 0.6);
  assert.equal(s.mirrors[0].deathsPerMinute, 2.4);
});

test("stand-in runs are summed by habit and bot level", () => {
  const run = (level, kills, deaths, lives) => match(level, level, null, {
    standIn: { kind: "rusher", team: "blue" }, seconds: 300,
    tracked: [{ id: 0, label: "rusher", team: "blue", lives, meanLifeSeconds: 300 / lives, kills, deaths, deathCauses: deaths ? { "bullet front": deaths } : {}, diedSuppressed: 0, objectiveSeconds: 60 }],
  });
  const s = summarize([run("recruit", 12, 1, 2), run("recruit", 8, 3, 4), run("veteran", 2, 4, 5)]);
  assert.equal(s.ladder.length, 0);
  const recruit = s.standIns.find((r) => r.level === "recruit");
  assert.deepEqual([recruit.runs, recruit.kills, recruit.deaths, recruit.killsPerDeath, recruit.meanLifeSeconds], [2, 20, 4, 5, 100]);
  assert.equal(recruit.objectiveShare, 0.2);
  assert.deepEqual(recruit.deathCauses, { "bullet front": 4 });
  assert.equal(s.standIns.find((r) => r.level === "veteran").killsPerDeath, 0.5);
  assert.match(markdown(s), /rusher \| recruit \| 2 /);
});

test("the hive brain is set beside the legacy brain on the same side and seeds, and kept out of the ladder", () => {
  const brains = (blue, red, seed, winner, scores) => match("regular", "regular", winner, { bracket: "brains", map: "gallipoli", seed, brains: { blue, red }, scores, botWork: { peak: 5000, average: 400 } });
  const s = summarize([
    // Seed 1: legacy attackers fail, hive attackers win; hive defenders hold as legacy ones did, giving up fewer flags.
    brains("legacy", "legacy", 1, "red", { blue: 5, red: 2 }),
    brains("hive", "legacy", 1, "blue", { blue: 8, red: 0 }),
    brains("legacy", "hive", 1, "red", { blue: 3, red: 4 }),
    // Seed 2: unfinished in the control; hive attackers lose, hive defenders win.
    brains("legacy", "legacy", 2, null, { blue: 6, red: 1 }),
    brains("hive", "legacy", 2, "red", { blue: 6, red: 1 }),
    brains("legacy", "hive", 2, "red", { blue: 6, red: 1 }),
    // Seed 3 has no control yet: left out.
    brains("hive", "legacy", 3, "blue", { blue: 8, red: 0 }),
    match("regular", "regular", "blue"),
  ]);
  assert.equal(s.mirrors.length, 1);
  assert.equal(s.mirrors[0].matches, 1);
  const [blue, red] = s.brains;
  assert.deepEqual([blue.side, blue.seeds, blue.hiveWins, blue.hiveLosses, blue.hiveUnfinished], ["blue", 2, 1, 1, 0]);
  assert.deepEqual([blue.legacyWins, blue.legacyLosses, blue.legacyUnfinished], [0, 1, 1]);
  assert.deepEqual([blue.better, blue.worse, blue.same], [1, 1, 0]);
  assert.deepEqual([red.side, red.hiveWins, red.legacyWins], ["red", 2, 1]);
  assert.deepEqual([red.better, red.worse, red.same], [2, 0, 0]);
  assert.equal(red.marginHive, -2);
  assert.equal(red.marginLegacy, -4);
  assert.match(markdown(s), /## Hive brain against legacy/);
  assert.doesNotMatch(markdown(summarize([match("regular", "regular", "blue")])), /Hive brain/);
});
