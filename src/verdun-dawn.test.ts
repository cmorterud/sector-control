import { test, expect } from "vitest";
import { verdunMap } from "./verdun-map";
import { mapLooks, sunDirection } from "./map-look";
import { lightShaftsByDefault, lightShaftsFor } from "./light-shafts";
import { BattlefieldFeedback, dawnChorusRules, type SoundCue } from "./battlefield";
import { Game, TestCollision } from "./simulation";
import { groundHeight } from "./map";
import { treeHasCrown } from "./vegetation";
import { forestVoice } from "./forest-sound";

test("opens Verdun at dawn: a low sun over the German side that climbs as the mist lifts", () => {
  const look = mapLooks.verdun;
  expect(look.sun.elevation).toBeLessThan(14);
  expect(look.sunPath!.elevation).toBeGreaterThan(look.sun.elevation + 10);
  // The light comes from the east, behind the attack, so the woods throw long shadows west.
  expect(sunDirection(look)[0]).toBeGreaterThan(0);
  expect(look.fogLift!.start).toBeLessThan(look.fog.start);
  expect(look.fogLift!.seconds).toBeGreaterThanOrEqual(180);
  // Light shafts through the mist are on by default at Verdun only.
  expect([...lightShaftsByDefault]).toEqual(["verdun"]);
  expect(lightShaftsFor(verdunMap, true)).toBeDefined();
});

const at = (x: number, z: number) => {
  const g = new Game(new TestCollision(verdunMap), false, 5000, 12345, undefined, { map: verdunMap });
  Object.assign(g.players[0], { x, z, y: groundHeight(x, z, verdunMap), protectedUntil: 0 });
  const cues: SoundCue[] = [], f = new BattlefieldFeedback((c) => cues.push(c));
  g.tick = 450; f.reset(g);
  return { g, f, birds: () => cues.filter((c) => c.kind === "birdsong") };
};

test("sings in the standing woods at first light, and falls silent near the shelling", () => {
  expect(forestVoice("birdsong")!.frequency).toBeGreaterThan(2500);
  // Deep in the living wood of the French rear, birds sing from crowned trees.
  const crowned = verdunMap.vegetation!.filter((b) => b.kind === "tree" && treeHasCrown(b) && b.x < -100 && Math.abs(b.z) < 40);
  const tree = crowned[0];
  const wood = at(tree.x + 2, tree.z);
  for (let i = 0; i < 30 * 30; i++) { wood.f.step(wood.g); wood.g.tick++; }
  expect(wood.birds().length).toBeGreaterThanOrEqual(3);
  for (const c of wood.birds()) expect(Math.hypot(c.at.x - tree.x, c.at.z - tree.z)).toBeLessThan(40);
  // Among the dead stakes between the lines, none.
  const dead = at(0, -12);
  for (let i = 0; i < 30 * 30; i++) { dead.f.step(dead.g); dead.g.tick++; }
  expect(dead.birds()).toHaveLength(0);
  // A shell near the wood silences it for a while.
  const hushed = at(tree.x + 2, tree.z);
  hushed.g.events.push({ type: "artilleryImpact", tick: hushed.g.tick, id: 1, at: { x: tree.x, y: 2, z: tree.z + 20 }, radius: 6 } as never);
  hushed.f.step(hushed.g); hushed.g.events.length = 0;
  for (let i = 0; i < (dawnChorusRules.hushSeconds - 2) * 30; i++) { hushed.f.step(hushed.g); hushed.g.tick++; }
  expect(hushed.birds()).toHaveLength(0);
}, 60000);
