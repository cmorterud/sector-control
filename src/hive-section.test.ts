import { expect, test } from "vitest";
import { battlefields, battleModes } from "./battlefields";
import { commandHive } from "./hive-command";
import { reportSighting } from "./hive-picture";
import { flankPoint, sectionRules, squadDrill } from "./hive-section";
import { dist } from "./map";
import { Game, TestCollision, pathfind, prepareNavigation, type Soldier, type Team } from "./simulation";
import { planVillageMove } from "./village-tactics";

const map = battleModes(battlefields.find((m) => m.id === "verdun")!).find((m) => m.id === "domination")!.map;
const battle = (options: object = {}) =>
  new Game(new TestCollision(map), true, 9000, 7, { brain: "hive" }, { map, teamSize: 24, humanPlayerIds: [], ambientArtillery: false, ...options });
const squadsOf = (g: Game, team: Team) => g.tactics!.squads.filter((s) => s.team === team && s.commanded);
function front(g: Game) {
  g.sectors.forEach((s, i) => Object.assign(s, i < 3 ? { owner: "blue", control: 1 } : i > 3 ? { owner: "red", control: -1 } : { owner: null, control: 0 }, { contested: false }));
}
// Blue learns of red soldiers standing round a point.
function sighted(g: Game, at: { x: number; z: number }, count: number, from: number) {
  const blue = g.players.find((p) => p.team === "blue")!;
  g.players.filter((p) => p.team === "red").slice(from, from + count).forEach((q, k) => {
    q.x = at.x + (k % 3) * 1.5; q.z = at.z + Math.floor(k / 3) * 1.5;
    reportSighting(g, blue, q);
  });
}
// The side commits to the empty middle flag, then finds it defended.
function defendedMiddle(g: Game) {
  front(g);
  commandHive(g, "blue", squadsOf(g, "blue"));
  expect(g.picture!.sides.blue!.board!.main).toBe(3);
  sighted(g, g.sectors[3], 4, 0);
  g.tick += 60;
  expect(commandHive(g, "blue", squadsOf(g, "blue"))).toBe(true);
  const board = g.picture!.sides.blue!.board!;
  return squadsOf(g, "blue").filter((q) => board.missions[q.id].flag === 3 && board.missions[q.id].kind === "assault");
}
const members = (g: Game, ids: number[]) => ids.map((id) => g.players.find((p) => p.id === id)!);

test("a squad sent against a defended flag flanks by the side with less enemy on it, and keeps that side", () => {
  const g = battle();
  const flag = g.sectors[3];
  const s = defendedMiddle(g)[0];
  const drill = squadDrill(s)!;
  expect(drill.kind).toBe("fixAndFlank");
  expect(dist(drill.side, flag)).toBeCloseTo(sectionRules.offset, 0);
  // Enemies now seen on that very side: a fresh squad would pick the other,
  // but this one keeps the flank it chose for the mission.
  sighted(g, drill.side, 5, 6);
  g.tick += 60;
  commandHive(g, "blue", squadsOf(g, "blue"));
  expect(squadDrill(s)!.side).toEqual(drill.side);
  // A squad choosing now goes round the other side.
  const other = battle();
  front(other);
  commandHive(other, "blue", squadsOf(other, "blue"));
  sighted(other, other.sectors[3], 4, 0);
  sighted(other, drill.side, 5, 6);
  other.tick += 60;
  commandHive(other, "blue", squadsOf(other, "blue"));
  const twin = squadsOf(other, "blue").find((q) => q.id === s.id)!;
  expect(dist(squadDrill(twin)!.side, drill.side)).toBeGreaterThan(sectionRules.offset);
});

test("two of five soldiers are the flankers, and nobody flanks an undefended flag or on the legacy brain", () => {
  const g = battle();
  const s = defendedMiddle(g)[0];
  const men = members(g, s.members);
  for (const p of men) p.objective = 3;
  expect(men.map((p) => !!flankPoint(g, p, s))).toEqual(men.map((_, i) => sectionRules.places.includes(i % sectionRules.every)));
  // Sent elsewhere, a soldier is no flanker of this flag.
  men[1].objective = 4;
  expect(flankPoint(g, men[1], s)).toBeNull();
  // Nothing believed on the flag: no drill.
  const quiet = battle();
  front(quiet);
  commandHive(quiet, "blue", squadsOf(quiet, "blue"));
  expect(squadsOf(quiet, "blue").every((q) => !squadDrill(q))).toBe(true);
  // The legacy side of a mixed battle gets none either.
  const mixed = battle({ sideBrain: { blue: "legacy", red: "hive" } });
  for (let i = 0; i < 120; i++) mixed.step({ x: 0, z: 0, yaw: 0, pitch: 0 } as never);
  expect(squadsOf(mixed, "blue").every((q) => !squadDrill(q))).toBe(true);
});

test("the flankers take posts round the chosen side of the flag and the others do not", () => {
  const g = battle();
  prepareNavigation(g.map);
  const squads = defendedMiddle(g).filter((q) => squadDrill(q));
  expect(squads.length).toBeGreaterThan(0);
  const toSide = (p: Soldier, side: { x: number; z: number }) => dist(p.villagePlan!.goal, side);
  const flank: number[] = [], rest: number[] = [];
  for (const s of squads) {
    const side = squadDrill(s)!.side;
    for (const p of members(g, s.members)) {
      p.objective = 3;
      g.tick++;
      planVillageMove(g, p, (a, b) => pathfind(a, b, g.map));
      if (!p.villagePlan) continue;
      (flankPoint(g, p, s) ? flank : rest).push(toSide(p, side));
      if (flankPoint(g, p, s)) expect(p.villagePlan.capture).toBe(false);
    }
  }
  expect(flank.length).toBeGreaterThan(0);
  expect(rest.length).toBeGreaterThan(0);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  // Flankers' posts are nearer the flank point than the flag is; the rest's are not.
  expect(mean(flank)).toBeLessThan(sectionRules.offset - 3);
  expect(mean(rest)).toBeGreaterThan(mean(flank) + 4);
});
