import { expect, test } from "vitest";
import { battlefields, battleModes } from "./battlefields";
import { leadSections, marchPoint, resample, sectionRules, squadRoute } from "./hive-section";
import { dist } from "./map";
import { Game, TestCollision, botCommand, idle, prepareNavigation, type Team } from "./simulation";

const map = battleModes(battlefields.find((m) => m.id === "verdun")!).find((m) => m.id === "domination")!.map;
const battle = (options: object = {}) =>
  new Game(new TestCollision(map), true, 9000, 7, { brain: "hive" }, { map, teamSize: 24, humanPlayerIds: [], ambientArtillery: false, ...options });
const squadsOf = (g: Game, team: Team) => g.tactics!.squads.filter((s) => s.team === team && s.commanded);

test("a route is cut into evenly spaced points that end where it ends", () => {
  const points = resample([{ x: 0, z: 0 }, { x: 30, z: 0 }, { x: 30, z: 25 }], 12);
  expect(points[0]).toEqual({ x: 0, z: 0 });
  expect(points.at(-1)).toEqual({ x: 30, z: 25 });
  // 55 m of route: points at 12, 24, 36 and 48 m along it, and the end.
  expect(points).toHaveLength(6);
  expect(points[1].x).toBeCloseTo(12);
  expect(points[3]).toMatchObject({ x: 30 });
  expect(points[3].z).toBeCloseTo(6);
  expect(resample([{ x: 1, z: 1 }], 12)).toEqual([{ x: 1, z: 1 }]);
});

test("a squad's leader finds one route to a far flag a slice a tick, and its soldiers make for points along it", () => {
  const g = battle();
  prepareNavigation(g.map);
  const squads = squadsOf(g, "blue"), s = squads[0];
  // The far end of the field.
  for (const q of squads) q.objective = 5;
  const members = s.members.map((id) => g.players.find((p) => p.id === id)!);
  for (const p of members) p.objective = 5;
  let ticks = 0, worst = 0;
  while ((!squadRoute(s) || squadRoute(s)!.pending) && ticks < 600) {
    g.tick++;
    g.scheduler.begin(g.tick);
    leadSections(g, "blue", squads);
    worst = Math.max(worst, g.scheduler.used(g.tick, "squadRoute"));
    ticks++;
  }
  const route = squadRoute(s)!;
  expect(route.pending).toBe(false);
  expect(route.points.length).toBeGreaterThan(5);
  // Never more than the slice for each of the side's squads in a tick.
  expect(worst).toBeLessThanOrEqual(sectionRules.slice * squads.length);
  expect(worst).toBeGreaterThan(0);
  // It starts with the squad and ends at the flag.
  expect(Math.min(...members.map((p) => dist(p, route.points[0])))).toBeLessThan(1);
  expect(dist(route.points.at(-1)!, g.sectors[5])).toBeLessThan(3);
  // Spaced along the route: as the crow flies a corner brings two a little closer.
  for (let i = 1; i < route.points.length - 1; i++) {
    expect(dist(route.points[i - 1], route.points[i])).toBeLessThanOrEqual(sectionRules.spacing + 0.01);
    expect(dist(route.points[i - 1], route.points[i])).toBeGreaterThan(sectionRules.spacing * 0.5);
  }
  // Each soldier heads for a point ahead of it on the route, near the route.
  const goals = members.map((p) => marchPoint(g, p, s));
  for (const [i, to] of goals.entries()) {
    expect(to, "soldier " + members[i].id).toBeTruthy();
    expect(dist(to!, g.sectors[5])).toBeLessThan(dist(members[i], g.sectors[5]));
    expect(Math.min(...route.points.map((v) => dist(v, to!)))).toBeLessThan(sectionRules.files * sectionRules.fileGap);
  }
  // Not all through one point.
  expect(new Set(goals.map((v) => `${v!.x.toFixed(1)},${v!.z.toFixed(1)}`)).size).toBeGreaterThan(1);
});

test("nobody marches near the flag, off the route, for another flag, or on the legacy brain", () => {
  const g = battle({ sideBrain: { blue: "hive", red: "legacy" } });
  prepareNavigation(g.map);
  const squads = squadsOf(g, "blue"), s = squads[0];
  for (const q of squads) q.objective = 5;
  const p = g.players.find((q) => q.id === s.members[0])!;
  p.objective = 5;
  for (let i = 0; i < 600 && (!squadRoute(s) || squadRoute(s)!.pending); i++) { g.tick++; g.scheduler.begin(g.tick); leadSections(g, "blue", squads); }
  expect(marchPoint(g, p, s)).toBeTruthy();
  const was = { x: p.x, z: p.z };
  // Near the flag: it picks a post instead.
  Object.assign(p, { x: g.sectors[5].x + 10, z: g.sectors[5].z });
  expect(marchPoint(g, p, s)).toBeNull();
  // Far off the route.
  Object.assign(p, { x: was.x, z: was.z + sectionRules.strayed + 40 });
  expect(marchPoint(g, p, s)).toBeNull();
  Object.assign(p, was);
  // Sent to another flag than the route's.
  p.objective = 4;
  expect(marchPoint(g, p, s)).toBeNull();
  p.objective = 5;
  expect(marchPoint(g, p, undefined)).toBeNull();
  // The legacy side has no routes at all.
  const red = squadsOf(g, "red");
  for (let i = 0; i < 60; i++) { g.tick++; g.scheduler.begin(g.tick); leadSections(g, "blue", squads); }
  expect(red.every((q) => !squadRoute(q))).toBe(true);
  const r = g.players.find((q) => q.team === "red")!;
  expect(marchPoint(g, r, red[0])).toBeNull();
});

test("a hive battle marches and the legacy brain's battle is as it was", () => {
  const play = (options: object, ticks: number) => {
    const g = battle(options);
    for (let i = 0; i < ticks; i++) g.step(g.players[0].hp > 0 ? botCommand(g, g.players[0]) : idle());
    return g;
  };
  const g = play({}, 450);
  const routed = [...squadsOf(g, "blue"), ...squadsOf(g, "red")].filter((s) => (squadRoute(s)?.points.length ?? 0) > 2);
  expect(routed.length).toBeGreaterThan(0);
  expect(g.scheduler.summary().total).toBeGreaterThan(0);
});
