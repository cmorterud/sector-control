import { describe, expect, it } from "vitest";
import { canalCentreX, villageCanal, villageMap, villageOffensiveMap } from "./village-map";
import { blocked, canalDepthInto, groundHeight, walkSegment } from "./map";
import { Game, TestCollision, pathfind, botCommand } from "./simulation";
import { artilleryExplosionProfile } from "./destruction";
import { villageRoad } from "./ground-surface";
import { footSurface } from "./battlefield";

const scene = (bots = false) =>
  new Game(new TestCollision(villageMap), bots, 3600, 12345, undefined, {
    map: villageMap,
    humanPlayerIds: [],
    ambientArtillery: false,
  });
it("opens as the Mons attack, with every mode fought over the whole depth", () => {
  expect(villageOffensiveMap.offensive?.attacker).toBe("red");
  expect(villageOffensiveMap.offensive!.phases.map((p) => p.flags)).toEqual([["A", "B", "C"], ["D", "E", "F"], ["G", "H"]]);
  // Domination: seven flags from the slag heap to the swing bridge.
  expect(villageMap.sectors).toHaveLength(7);
  const xs = villageMap.sectors.map((s) => s.x);
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(170);
  const attack = villageOffensiveMap.sectors.map((s) => s.x);
  expect(Math.max(...attack) - Math.min(...attack)).toBeGreaterThan(170);
  // 1914: no gas and no flame-throwers on the canal.
  expect(villageMap.gas).toBe(false);
  expect(villageMap.flamethrower).toBe(false);
  expect(villageMap.terrain!.trenchLines).toHaveLength(0);
});
it("offers 50v50 domination with WW1 weapons and clear spawning/flag footing", () => {
  const g = scene(true);
  expect(g.players).toHaveLength(100);
  expect(g.scoring).toBe("domination");
  expect(g.players.filter((p) => p.weapon === "machineGun")).toHaveLength(8);
  for (const p of g.players) expect(blocked(p.x, p.z, 0.6, g.map)).toBe(false);
  for (const flag of [...g.sectors, ...villageOffensiveMap.sectors])
    expect(blocked(flag.x, flag.z, 0.5, g.map), flag.name).toBe(false);
});
it("closes the canal except at its three crossings", () => {
  for (const c of villageCanal.crossings) {
    expect(blocked(c.x - 4, c.z, 0.5, villageMap), c.id).toBe(false);
    expect(walkSegment({ x: c.x + c.w / 2 + 1, z: c.z }, { x: c.x - c.w / 2 - 1, z: c.z }, villageMap), c.id).toBe(true);
  }
  for (const z of [-80, -24, 30, 80]) {
    const x = canalCentreX(z);
    expect(canalDepthInto(x, z, villageMap)).toBeGreaterThan(6);
    expect(blocked(x, z, 0.5, villageMap)).toBe(true);
    expect(walkSegment({ x: x + 12, z }, { x: x - 12, z }, villageMap)).toBe(false);
    expect(groundHeight(x, z, villageMap)).toBeLessThan(villageCanal.water);
  }
});
it("connects both spawns to every flag in every mode", () => {
  const g = scene();
  const spawns = [villageMap.spawn.blue, villageMap.spawn.red, ...villageOffensiveMap.offensive!.phases.flatMap((p) => Object.values(p.spawn ?? {}))];
  for (const from of spawns)
    for (const flag of [...villageMap.sectors, ...villageOffensiveMap.sectors]) {
      let p = from;
      const route = pathfind(p, flag, g.map);
      expect(route.length, `${JSON.stringify(from)} to ${flag.name}`).toBeGreaterThan(0);
      for (const next of route) {
        expect(walkSegment(p, next, g.map), `${flag.name}: ${JSON.stringify([p, next])}`).toBe(true);
        p = next;
      }
    }
});
it("turns ruined walls into low rubble cover and persists excavation without editing the source map", () => {
  const g = scene(),
    wall = g.map.boxes.find((b) => b.id === "kit-school-wall-0-x-0-1-0")!;
  expect(wall).toBeDefined();
  const point = { x: wall.x, y: (wall.baseY ?? 0) + 0.7, z: wall.z - 0.5 };
  const before = groundHeight(point.x, point.z, g.map);
  for (let i = 0; i < 2; i++)
    g.explode(point, -1, null, { ...artilleryExplosionProfile, damage: 0 });
  expect(g.map.destruction!.objects[wall.id!].stage).toBe(2);
  // The fallen wall leaves a rubble pile (which the second blast may scatter).
  expect(
    Object.values(g.map.destruction!.objects).some(
      (o) =>
        o.original.kind === "rubble" && Math.hypot(o.original.x - point.x, o.original.z - point.z) < 6,
    ),
  ).toBe(true);
  expect(groundHeight(point.x, point.z, g.map)).toBeLessThan(before);
  expect(villageMap.boxes.some((b) => b.id === wall.id)).toBe(true);
  expect(villageMap.destruction).toBeUndefined();
});
it("keeps a distinct paved road and makes excavated paving sound like earth", () => {
  const g = scene();
  expect(villageRoad(g.map, -6, 30)).toBe(1);
  expect(villageRoad(g.map, -16, 30)).toBe(0);
  expect(footSurface({ x: -6, z: 30 }, g.map)).toBe("concrete");
  g.explode({ x: -6, z: 30, y: groundHeight(-6, 30, g.map) + 0.02 }, -1, null, {
    ...artilleryExplosionProfile,
    damage: 0,
  });
  expect(footSurface({ x: -6, z: 30 }, g.map)).toBe("mud");
});
it("lets both teams advance and contest the village in a live 100-soldier battle", () => {
  const g = scene(true);
  let shots = 0,
    captures = 0;
  const flags = new Set<string>();
  for (let tick = 0; tick < 1800; tick++) {
    g.step(botCommand(g, g.players[0]));
    for (const e of g.events) {
      if (e.type === "fire") shots++;
      if (e.type === "capture") captures++;
    }
    for (const p of g.players) if (p.x > -20 && p.x < 100) flags.add(p.team);
  }
  expect([...flags].sort()).toEqual(["blue", "red"]);
  // Squads fire from cover and fight fewer melee scrums than individual bots did.
  expect(shots).toBeGreaterThan(60);
  expect(captures).toBeGreaterThanOrEqual(2);
}, 30000);

describe("bot smoke screens", () => {
  function crossing() {
    const g = scene(true), p = g.players[8];
    Object.assign(p, {
      x: -11, z: 18, y: groundHeight(-11, 18, g.map), objective: 3,
      path: [{ x: -6, z: 18 }], nextThink: Infinity, protectedUntil: 0,
    });
    p.awareness.nextLook = Infinity;
    g.tick = 320;
    return { g, p };
  }

  it("holds smoke after spawning or when there is no pressure at the crossing", () => {
    const { g, p } = crossing();
    expect(botCommand(g, p).smoke).not.toBe(true);
    p.suppression = 0.25;
    g.tick = 248; // Old periodic throw for this soldier, even without contact.
    expect(botCommand(g, p).smoke).not.toBe(true);
    g.tick = 320;
    expect(botCommand(g, p).smoke).toBe(true);
    expect(p.smokes).toBe(1);
    p.reloadAt = g.tick + 30;
    expect(botCommand(g, p).smoke).not.toBe(true);
  });

  it("uses a recent sighting ahead and avoids duplicating a canister or cloud", () => {
    const { g, p } = crossing();
    p.awareness.observed = { x: 6, y: p.y + 1.5, z: 8 };
    p.awareness.seenAt = g.tick - 60;
    expect(botCommand(g, p).smoke).not.toBe(true);
    p.awareness.seenAt = g.tick;
    expect(botCommand(g, p).smoke).toBe(true);
    const at = { x: 3, y: p.y + 2, z: 20 };
    g.grenades.push({
      ...at, id: 1, actor: 9, team: p.team, kind: "smoke",
      vx: 0, vy: 0, vz: 0, bornAt: g.tick, explodeAt: g.tick + 75,
    });
    expect(botCommand(g, p).smoke).not.toBe(true);
    g.grenades = [];
    g.smokeClouds.push({ ...at, id: 1, actor: 9, team: p.team, bornAt: g.tick, expiresAt: g.tick + 600 });
    expect(botCommand(g, p).smoke).not.toBe(true);
    g.smokeClouds = [];
    p.smokes = 0;
    expect(botCommand(g, p).smoke).not.toBe(true);
  });
});
