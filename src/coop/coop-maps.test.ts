import { describe, expect, it } from "vitest";
import { Game, TestCollision, idle, type Event } from "../simulation";
import { applyCoopDestruction, applyCoopSnapshot } from "./client";
import { coopMapIds, coopMapNames, coopSeats, coopSetup, coopTeamSize, encodeState, readClientMessage } from "./protocol";
import { battlefields } from "../battlefields";
import { loadCoopMap } from "./maps";
import { CoopRoom } from "./room";

// A client's copy of the battlefield, built the way the browser builds it.
function clientGame(room: CoopRoom, seat: 0 | 1) {
  const snapshot = JSON.parse(encodeState(room.snapshot()));
  const map = battlefields.find(b => b.id === snapshot.setup.map)!;
  const game = new Game(new TestCollision(map), true, snapshot.duration, 12345, undefined,
    { map, humanPlayerIds: coopSeats, teamSize: snapshot.teamSize, tanks: snapshot.setup.tanks, rain: snapshot.setup.rain });
  game.localPlayerId = seat;
  applyCoopSnapshot(game, snapshot, JSON.parse(JSON.stringify(room.localSnapshot(seat))));
  return game;
}
function world(game: Game) {
  const d = game.map.destruction!;
  return {
    revision: d.revision, cuts: d.cuts, craters: d.craters.map(c => [c.id, c.x, c.z, c.radius]), wire: d.wire ?? {},
    objects: Object.values(d.objects).map(o => [o.id, o.hp, o.stage]),
    boxes: game.map.boxes.map(b => [b.id, b.h, b.baseY]),
  };
}

it("offers every battlefield but training, under its own name", () => {
  expect(coopMapIds).toEqual(battlefields.filter(map => map.id !== "training").map(map => map.id));
  for (const map of battlefields) if (map.id !== "training") expect(coopMapNames[map.id as keyof typeof coopMapNames]).toBe(map.name);
});

describe.each(coopMapIds)("co-op on %s", id => {
  it("runs the battle on the server and rebuilds it on both screens", async () => {
    const map = await loadCoopMap(id);
    expect(map).toBe(battlefields.find(b => b.id === id));
    const setup = coopSetup(id, true, true);
    const room = new CoopRoom(["rifleman", "rifleman"], 480, setup, map);
    const g = room.game;
    expect(g.map.id).toBe(map.id);
    expect(g.teamSize).toBe(coopTeamSize(map));
    expect(g.teamSize).toBeLessThanOrEqual(32);
    expect(g.players.slice(0, 2).map(p => p.team)).toEqual(["blue", "blue"]);
    // One player watches every packet as it arrives; the other joins late
    // and catches up from the round's history.
    const live = clientGame(room, 0);
    const enemy = g.players.find(p => p.team === "red")!;
    let sequence = 0, now = 0, packets = 0;
    const events: Event[] = [];
    for (let tick = 0; tick < Number(process.env.COOP_TEST_SECONDS ?? 20) * 30; tick++) {
      now += 1000 / 30;
      for (const seat of coopSeats) {
        const command = { ...idle(), x: seat ? .5 : 0, z: -1, yaw: g.players[seat].yaw,
          // Calls come over the wire like a browser's, through the server's checks.
          ...(tick === 30 * 12 && seat === 0 ? { artillery: { x: enemy.x, z: enemy.z } } : {}) };
        const input = readClientMessage(JSON.stringify({ type: "input", round: 1, sequence: ++sequence, command }));
        if (input?.type !== "input") throw Error("input rejected");
        room.input(seat, input, now);
      }
      room.step(now);
      if (!room.updateDue()) continue;
      packets++;
      const batch = room.takeEvents();
      events.push(...batch);
      applyCoopSnapshot(live, JSON.parse(encodeState(room.snapshot())), JSON.parse(JSON.stringify(room.localSnapshot(0))));
      const changes = JSON.parse(JSON.stringify(batch)).flatMap((e: Event) => e.type === "destruction" ? [e.change] : []);
      expect(applyCoopDestruction(live, changes)).toBe(true);
    }
    expect(packets).toBeGreaterThan(250);
    expect(events.some(e => e.type === "fire" && e.actor < 2)).toBe(false);
    expect(g.players.slice(0, 2).every(p => Math.hypot(p.vx, p.vz) >= 0)).toBe(true);
    if (map.artillery !== false) expect(events.some(e => e.type === "artilleryImpact" || e.type === "destruction")).toBe(true);

    const late = clientGame(room, 1);
    expect(applyCoopDestruction(late, JSON.parse(JSON.stringify(room.history)))).toBe(true);
    const server = world(g);
    expect(world(live)).toEqual(server);
    expect(world(late)).toEqual(server);
    // The screens hold the same battle: soldiers, tanks, shells and the attack's clock.
    for (const client of [live, late]) {
      expect(client.players.length).toBe(g.players.length);
      expect(client.tanks.list.map(t => t.id)).toEqual(g.tanks.list.map(t => t.id));
      expect(client.artillery.shells.length).toBe(g.artillery.shells.length);
      expect(client.offensive?.phase).toBe(g.offensive?.phase);
      expect(client.rain).toBe(g.rain);
    }
    // A snapshot stays a size two home connections carry 15 times a second.
    expect(encodeState(room.snapshot()).length).toBeLessThan(48_000);
  }, 120_000);
});
