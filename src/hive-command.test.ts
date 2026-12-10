import { expect, test } from "vitest";
import { battlefields, battleModes } from "./battlefields";
import { commandHive, commandRules, type Mission } from "./hive-command";
import { reportSighting } from "./hive-picture";
import { Game, TestCollision, botCommand, idle, type Team } from "./simulation";

// Verdun domination: seven flags along the battle's length, A-C nearest blue,
// D in the middle, E-G nearest red; 24 a side makes five squads.
const map = battleModes(battlefields.find((m) => m.id === "verdun")!).find((m) => m.id === "domination")!.map;
const battle = (options: object = {}) =>
  new Game(new TestCollision(map), true, 9000, 7, { brain: "hive" }, { map, teamSize: 24, humanPlayerIds: [], ambientArtillery: false, ...options });
const squadsOf = (g: Game, team: Team) => g.tactics!.squads.filter((s) => s.team === team && s.commanded);
// Blue holds its three, red its three, the middle is nobody's.
function front(g: Game) {
  g.sectors.forEach((s, i) => Object.assign(s, i < 3 ? { owner: "blue", control: 1 } : i > 3 ? { owner: "red", control: -1 } : { owner: null, control: 0 }, { contested: false }));
}
const plan = (g: Game, team: Team = "blue") => {
  expect(commandHive(g, team, squadsOf(g, team))).toBe(true);
  const board = g.picture!.sides[team]!.board!;
  const missions = Object.values(board.missions) as Mission[];
  const strength = (m: Mission) => squadsOf(g, team).find((s) => s.id === m.squad)!.members.length;
  const on = (kind: Mission["kind"], flag?: number) => missions.filter((m) => m.kind === kind && (flag === undefined || m.flag === flag));
  return { board, missions, strength, on, soldiers: (ms: Mission[]) => ms.reduce((n, m) => n + strength(m), 0) };
};
// Blue learns of `count` red soldiers standing at a flag.
function sighted(g: Game, flag: number, count: number, from = 0) {
  const blue = g.players.find((p) => p.team === "blue")!;
  g.players.filter((p) => p.team === "red").slice(from, from + count).forEach((q, k) => {
    q.x = g.sectors[flag].x + (k % 3) * 2; q.z = g.sectors[flag].z + Math.floor(k / 3) * 2;
    reportSighting(g, blue, q);
  });
}

test("one flag is the main effort and most of the side goes there together", () => {
  const g = battle();
  front(g);
  const { board, missions, on, soldiers } = plan(g);
  expect(missions).toHaveLength(squadsOf(g, "blue").length);
  // The empty middle flag is the cheapest thing to take.
  expect(board.main).toBe(3);
  const assault = on("assault");
  expect(new Set(assault.map((m) => m.flag))).toEqual(new Set([3]));
  expect(soldiers(assault)).toBeGreaterThanOrEqual(commandRules.minMass);
  // Nothing else gets more than a squad: enough to pin it, no more.
  for (const flag of [4, 5, 6]) expect(on("fix", flag).length).toBeLessThanOrEqual(1);
  // With five squads one is kept back, on a flag of its own.
  const reserve = on("reserve");
  expect(reserve).toHaveLength(1);
  expect(g.sectors[reserve[0].flag].owner).toBe("blue");
  expect(squadsOf(g, "blue").find((s) => s.id === reserve[0].squad)!.reserve).toBe(true);
  // Every squad's flag is its mission's.
  for (const s of squadsOf(g, "blue")) expect(s.objective).toBe(board.missions[s.id].flag);
});

test("a flag of its own with enemies believed near is held, with more for a bigger threat", () => {
  const few = battle();
  front(few);
  sighted(few, 1, 2);
  const a = plan(few);
  expect(a.on("hold", 1).length).toBeGreaterThanOrEqual(1);
  const many = battle();
  front(many);
  sighted(many, 1, 12);
  const b = plan(many);
  expect(b.soldiers(b.on("hold", 1))).toBeGreaterThan(a.soldiers(a.on("hold", 1)));
  // No threat, nobody tied down holding.
  const quiet = battle();
  front(quiet);
  expect(plan(quiet).on("hold")).toHaveLength(0);
});

test("the main effort is kept while it is fresh, changed when plainly worse, and replaced when it falls", () => {
  const g = battle();
  front(g);
  expect(plan(g).board.main).toBe(3);
  // The middle turns out to be full of enemies: for a while the side stays on it.
  sighted(g, 3, 12);
  g.tick += 60;
  expect(plan(g).board.main).toBe(3);
  // Past the commitment, with the sightings renewed, it looks elsewhere.
  g.tick += commandRules.commitTicks;
  sighted(g, 3, 12);
  const moved = plan(g).board;
  expect(moved.main).not.toBe(3);
  expect(moved.mainSince).toBe(g.tick);
  // That flag falls to blue: a new main effort at once.
  const was = moved.main;
  Object.assign(g.sectors[was], { owner: "blue", control: 1 });
  g.tick += 60;
  const next = plan(g).board;
  expect(next.main).not.toBe(was);
  expect(g.sectors[next.main].owner).not.toBe("blue");
});

test("a mission keeps the tick it was first given while it does not change", () => {
  const g = battle();
  front(g);
  const first = { ...plan(g).board.missions };
  g.tick += 60;
  const second = plan(g).board.missions;
  for (const id of Object.keys(first)) {
    expect(second[+id].flag).toBe(first[+id].flag);
    expect(second[+id].since).toBe(first[+id].since);
  }
});

test("in a battle the hive side plans on its board and the legacy side has none", () => {
  const g = battle({ sideBrain: { blue: "hive", red: "legacy" } });
  for (let i = 0; i < 300; i++) g.step(g.players[0].hp > 0 ? botCommand(g, g.players[0]) : idle());
  const board = g.picture!.sides.blue!.board!;
  expect(board.plannedAt).toBeGreaterThan(0);
  expect(Object.keys(board.missions)).toHaveLength(squadsOf(g, "blue").length);
  expect(g.picture!.sides.red).toBeUndefined();
  // The same battle twice plans the same.
  const again = battle({ sideBrain: { blue: "hive", red: "legacy" } });
  for (let i = 0; i < 300; i++) again.step(again.players[0].hp > 0 ? botCommand(again, again.players[0]) : idle());
  expect(again.picture!.sides.blue!.board).toEqual(board);
});

test("squads holding threatened flags stay on them when the threats change order", () => {
  const g = battle();
  front(g);
  sighted(g, 1, 6);
  sighted(g, 2, 3, 6);
  const first = plan(g);
  const holders = (p: ReturnType<typeof plan>, flag: number) => p.on("hold", flag).map((m) => m.squad).sort();
  const b = holders(first, 1), c = holders(first, 2);
  expect(b.length).toBeGreaterThan(0);
  expect(c.length).toBeGreaterThan(0);
  // Now C looks the worse off: three more seen there, B's reports a little older.
  g.tick += 60;
  sighted(g, 2, 8, 6);
  const second = plan(g);
  for (const id of b) expect(holders(second, 1)).toContain(id);
  for (const id of c) expect(holders(second, 2)).toContain(id);
});

test("the defenders of an offensive garrison every flag it is after and keep their squads on them", () => {
  const village = battleModes(battlefields.find((m) => m.id === "village")!).find((m) => m.id === "default")!.map;
  const g = new Game(new TestCollision(village), true, 9000, 7, { brain: "hive" }, { map: village, humanPlayerIds: [], ambientArtillery: false });
  const defender: Team = g.offensive!.attacker === "blue" ? "red" : "blue";
  const first = plan(g, defender);
  const flags = [...new Set(first.on("hold").map((m) => m.flag))];
  // More than one flag is under attack at the start, and each has a garrison.
  expect(flags.length).toBeGreaterThan(1);
  const total = squadsOf(g, defender).reduce((n, s) => n + s.members.length, 0);
  for (const flag of flags) expect(first.soldiers(first.on("hold", flag))).toBeGreaterThanOrEqual(Math.floor((total * commandRules.garrisonShare) / flags.length) - 5);
  // Enemies show up at one of them: it is reinforced, and every other flag
  // keeps squads that were already on it.
  const before = Object.fromEntries(flags.map((flag) => [flag, first.on("hold", flag).map((m) => m.squad)]));
  const spotter = g.players.find((p) => p.team === defender)!;
  g.players.filter((p) => p.team !== defender).slice(0, 10).forEach((q, k) => { q.x = g.sectors[flags[0]].x + k; q.z = g.sectors[flags[0]].z; reportSighting(g, spotter, q); });
  g.tick += 60;
  const second = plan(g, defender);
  expect(second.soldiers(second.on("hold", flags[0]))).toBeGreaterThanOrEqual(first.soldiers(first.on("hold", flags[0])));
  for (const flag of flags) {
    const now = second.on("hold", flag).map((m) => m.squad);
    expect(now.filter((id) => before[flag].includes(id)).length, "flag " + flag).toBeGreaterThanOrEqual(Math.min(2, before[flag].length));
  }
});
