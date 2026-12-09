import { expect, test } from "vitest";
import { cloudExposure, cloudPatches, gasCost, gasPoolRules, gasShellOffsets, type GasCloud } from "./gas";
import { dist, playArea, type Vec } from "./map";
import { Game, TestCollision } from "./simulation";
import { verdunMap } from "./verdun-map";

// Server stalls (2026-12-09): each test pins a fix that keeps one tick's work
// bounded without changing what bots decide.

test("gas route cost answers far edges from the reach box and matches the full check everywhere", () => {
  const g = new Game(new TestCollision(verdunMap), true, 5000, 12345, undefined, { map: verdunMap });
  const clouds: GasCloud[] = [
    { id: 1, team: "red", actor: 0, x: 0, z: 30, heading: Math.PI / 2, landAt: 0, endsAt: 100_000 },
    { id: 2, team: "blue", actor: 1, x: -60, z: -20, heading: 0.4, landAt: 40, endsAt: 100_000 },
  ];
  g.gas.clouds.push(...clouds);
  g.tick = gasShellOffsets(clouds[1])[7] + (gasPoolRules.settleSeconds + 3) * 30;
  const cost = gasCost(g)!;
  const full = (a: Vec, b: Vec) => cloudExposure(g, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, 3) ? dist(a, b) * 4 : 0;
  // Edges across the whole field, and many inside and around each patch's pooled reach.
  const area = playArea(verdunMap);
  let random = 7;
  const r = () => (random = (random * 16807) % 2147483647) / 2147483647;
  const points: Vec[] = Array.from({ length: 4000 }, () => ({ x: (r() - .5) * area.width, z: (r() - .5) * area.depth }));
  for (const c of clouds) for (const p of cloudPatches(c, g.tick, area, verdunMap))
    for (let k = 0; k < 200; k++) points.push({ x: p.x + (r() - .5) * 40, z: p.z + (r() - .5) * 40 });
  let inGas = 0;
  for (const a of points) {
    const b = { x: a.x + (r() - .5) * 6, z: a.z + (r() - .5) * 6 };
    expect(cost(a, b)).toBe(full(a, b));
    if (full(a, b)) inGas++;
  }
  expect(inGas).toBeGreaterThan(100);
});

test("shells that strike in the same tick burst one a tick, each where it struck", async () => {
  const { advanceArtillery, artilleryRules, launchShell } = await import("./artillery");
  const g = new Game(new TestCollision(verdunMap), true, 5000, 12345, undefined, { map: verdunMap, ambientArtillery: false });
  const targets = [{ x: 10, z: 0 }, { x: 20, z: 5 }, { x: 30, z: -5 }, { x: 40, z: 0 }];
  for (const t of targets) launchShell(g, t, 1, -1, "red");
  const bursts: { tick: number; x: number; z: number }[] = [];
  for (let i = 0; i < 200 && bursts.length < targets.length; i++) {
    g.tick++;
    g.events = [];
    advanceArtillery(g);
    for (const e of g.events) if (e.type === "artilleryImpact") bursts.push({ tick: g.tick, x: e.at.x, z: e.at.z });
  }
  expect(bursts).toHaveLength(targets.length);
  const perTick = new Map<number, number>();
  for (const b of bursts) perTick.set(b.tick, (perTick.get(b.tick) ?? 0) + 1);
  expect(Math.max(...perTick.values())).toBeLessThanOrEqual(artilleryRules.burstsPerTick);
  // All of them within a few ticks of the first, near where each was aimed.
  expect(bursts.at(-1)!.tick - bursts[0].tick).toBeLessThanOrEqual(targets.length);
  for (const b of bursts) expect(Math.min(...targets.map(t => Math.hypot(t.x - b.x, t.z - b.z)))).toBeLessThan(15);
});
