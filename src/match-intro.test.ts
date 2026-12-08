import { expect, it } from "vitest";
import { Game, TestCollision } from "./simulation";
import { groundHeight, playArea, type MapDefinition } from "./map";
import { verdunMap } from "./verdun-map";
import { trenchMap } from "./trench-map";
import { fortVauxMap } from "./fort-vaux-map";
import { springOffensiveMap } from "./spring-offensive-map";
import { gallipoliMap } from "./gallipoli-map";
import { MatchIntro, facingYaw, homeShot, introOrders, introRules, planIntro, standToSeconds, type IntroHome } from "./match-intro";

function setUp(map: MapDefinition, humanTeam: "blue" | "red" = "blue") {
  const collision = new TestCollision(map);
  const g = new Game(collision, true, 480 * 30, 7, undefined, { map, humanPlayerIds: [0], ambientArtillery: false, humanTeam, teamSize: 6, standTo: standToSeconds(map) * 30 });
  const area = playArea(g.map);
  const scene = {
    ground: (x: number, z: number) => g.map.sky ? Number.NaN : groundHeight(x, z, g.map),
    ray: (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => collision.ray(a, b),
    extent: { x: area.width / 2, z: area.depth / 2 },
    enclosed: !!g.map.fort,
  };
  const p = g.localPlayer;
  const home: IntroHome = { eye: { x: p.x, y: p.y + 1.65, z: p.z }, yaw: p.yaw, pitch: 0, firstPerson: true };
  const plan = planIntro(g, p.team);
  return { g, plan, intro: new MatchIntro(plan, scene), home, scene };
}

it("stands a match to for exactly as long as its intro runs, or not at all behind a zero hour", () => {
  for (const map of [verdunMap, trenchMap, fortVauxMap]) {
    const { g, plan } = setUp(map);
    expect(g.standTo).toBe(plan.length * 30);
    expect(plan.length).toBeGreaterThanOrEqual(introRules.flyMin + introRules.drop);
    expect(plan.length).toBeLessThanOrEqual(introRules.flyMax + introRules.drop);
  }
  const { g, plan } = setUp(springOffensiveMap);
  expect(g.standTo).toBe(0);
  expect(plan.zeroHour).toBe(true);
  // The intro fills the bombardment and ends on the whistle.
  expect(plan.length * 30).toBe(g.offensive!.zeroHour!.at);
});

it("names the place, the armies and the job", () => {
  const { plan } = setUp(gallipoliMap, "red");
  expect(plan.title.ours).toBe("Ottoman Empire");
  expect(plan.title.theirs).toBe("ANZAC");
  expect(plan.title.mode).toBe("DEFEND");
  expect(plan.attacking).toBe(false);
  expect(plan.orders).toMatch(/^Hold /);
  const attack = setUp(gallipoliMap, "blue").plan;
  expect(attack.orders).toMatch(/^Take /);
  expect(introOrders(setUp(verdunMap).g, "blue")).toMatch(/^Take and hold /);
});

it("flies the objectives from the enemy's end to the player's, then drops into his eyes", () => {
  for (const map of [verdunMap, trenchMap, springOffensiveMap, gallipoliMap]) {
    const { plan, intro, home, scene, g } = setUp(map);
    expect(plan.stops.length).toBeGreaterThan(1);
    expect(plan.stops.length).toBeLessThanOrEqual(introRules.maxStops - 1);
    // Ordered away from the player's own spawn, the furthest first.
    const own = g.localPlayer, away = (s: { x: number; z: number }) => Math.hypot(s.x - own.x, s.z - own.z);
    expect(away(plan.stops[0])).toBeGreaterThan(away(plan.stops.at(-1)!));
    let last = intro.shot(0, home)!, worst = 0;
    for (let t = 1 / 30; t < plan.length; t += 1 / 30) {
      const c = intro.shot(t, home)!;
      const step = Math.hypot(c.x - last.x, c.y - last.y, c.z - last.z);
      worst = Math.max(worst, step);
      const ground = scene.ground(c.x, c.z);
      if (Number.isFinite(ground)) expect(c.y, `${map.id} at ${t.toFixed(2)} s`).toBeGreaterThan(ground + 0.5);
      last = c;
    }
    // Smooth: never a cut, however fast the flight.
    expect(worst, map.id).toBeLessThan(2.5);
    // It ends on the player's own view, ready to hand over.
    const end = homeShot(home);
    expect(Math.hypot(last.x - end.x, last.y - end.y, last.z - end.z)).toBeLessThan(0.3);
    expect(intro.shot(plan.length, home)).toBeNull();
    // Each objective is named as the camera passes it.
    const named = new Set<number>();
    for (let t = 0; t < plan.dropAt; t += 0.1) { const n = intro.naming(t); if (n && n.alpha > 0.8) named.add(n.index); }
    expect(named.size, map.id).toBeGreaterThanOrEqual(plan.stops.length - 1);
  }
});

it("pushes down the passage in the fort rather than flying over its roof", () => {
  const { plan, intro, home } = setUp(fortVauxMap);
  expect(plan.stops).toEqual([]);
  const start = intro.shot(0, home)!;
  expect(start.y).toBeLessThan(home.eye.y + 1.5);
  expect(Math.hypot(start.x - home.eye.x, start.z - home.eye.z)).toBeLessThan(7);
});

it("skips to the drop and counts down to the hand-over", () => {
  const { plan, intro } = setUp(verdunMap);
  expect(intro.count(1)).toBe(0);
  expect(intro.skip(1)).toBe(introRules.drop);
  expect(intro.time(1)).toBeCloseTo(plan.dropAt);
  expect(intro.count(intro.time(1))).toBe(introRules.drop);
  // Nothing more to skip once the drop has begun.
  expect(intro.skip(1.5)).toBe(0);
  expect(intro.done(intro.time(1 + introRules.drop))).toBe(true);
});

it("hands over facing the nearest objective the player's side doesn't hold", () => {
  const { g } = setUp(trenchMap);
  const p = g.localPlayer, yaw = facingYaw(g, p.team, p);
  const ahead = { x: p.x + Math.sin(yaw) * 10, z: p.z - Math.cos(yaw) * 10 };
  const enemy = g.map.spawn[p.team === "blue" ? "red" : "blue"];
  expect(Math.hypot(ahead.x - enemy.x, ahead.z - enemy.z)).toBeLessThan(Math.hypot(p.x - enemy.x, p.z - enemy.z));
});
