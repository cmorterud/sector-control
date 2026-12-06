import { test, expect } from "vitest";
import { Game, TestCollision, botCommand, idle, currentNavigationGraph } from "./simulation";
import { springOffensiveMap } from "./spring-offensive-map";

// A shell only re-runs the walk checks over the ground it cut (and one cell
// around it). After the zero hour barrage, the graph built that way must be
// the one a rebuild from nothing gives.
test("the navigation graph kept up through a barrage matches a fresh build", () => {
  const map = springOffensiveMap;
  const g = new Game(new TestCollision(map), true, 2000, 4, undefined, { map, teamSize: 12, humanPlayerIds: [] });
  for (let i = 0; i < 1200; i++) g.step(g.players[0].hp > 0 ? botCommand(g, g.players[0]) : idle());
  expect(g.map.destruction!.craters.length).toBeGreaterThan(20);
  const kept = currentNavigationGraph(g.map), fresh = currentNavigationGraph(g.map, true);
  expect(kept.nodes).toEqual(fresh.nodes);
  expect(kept.edges).toEqual(fresh.edges);
}, 120_000);
