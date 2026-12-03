import { fortVauxMap } from "../fort-vaux-map";
import type { Loadout } from "../loadouts";
import { Game, TestCollision, idle, type Command, type Event } from "../simulation";
import { coopSeats, coopTickRate, rallyCooldownTicks, rallyVisibleTicks, saluteCooldownTicks, snapshotTicks,
  type Input, type RallyPoint, type Seat, type Snapshot } from "./protocol";
import { beckonDurationTicks, beckonHandsFree, saluteActive, saluteHandsFree } from "./salute";
import { localSoldierSnapshot, soldierSnapshot } from "./soldier-snapshot";

const inputExpiresMs = 500;
const maxPendingInputs = 8;
const inputState = () => ({
  pending: [] as Input[], received: 0, applied: 0, lastReceivedAt: -Infinity, last: idle(),
});

export class CoopRoom {
  readonly game: Game;
  private readonly inputs = [inputState(), inputState()];
  private readonly salutes: [number, number] = [-saluteCooldownTicks, -saluteCooldownTicks];
  private readonly rallies: [RallyPoint | null, RallyPoint | null] = [null, null];
  private events: Event[] = [];

  constructor(kits: readonly [Loadout, Loadout], seconds = 480) {
    this.game = new Game(new TestCollision(fortVauxMap), true, seconds * coopTickRate, 12345,
      { difficulty: "regular" }, { map: fortVauxMap, humanPlayerIds: coopSeats });
    for (const seat of coopSeats) this.game.selectLoadout(this.game.players[seat], kits[seat]);
  }

  input(seat: Seat, input: Input, now: number) {
    const state = this.inputs[seat];
    if (input.sequence <= state.received) return;
    state.received = input.sequence;
    state.lastReceivedAt = now;
    state.pending.push(input);
    if (state.pending.length > maxPendingInputs) state.pending.shift();
  }

  clearInput(seat: Seat) {
    const state = this.inputs[seat];
    state.pending.length = 0;
    state.applied = state.received;
    state.lastReceivedAt = -Infinity;
    state.last = idle();
  }

  step(now: number) {
    if (this.game.phase !== "playing") return;
    const commands = new Map<Seat, Command>();
    for (const seat of coopSeats) {
      const state = this.inputs[seat];
      if (now - state.lastReceivedAt >= inputExpiresMs) {
        this.clearInput(seat);
        continue;
      }
      const entry = state.pending.shift();
      const tick = this.game.tick, player = this.game.players[seat];
      let command: Command;
      if (entry) {
        state.applied = entry.sequence;
        command = entry.command;
        const lastRally = this.rallies[seat];
        if (entry.rally && player.hp > 0 && !command.redeploy &&
            (!lastRally || tick - lastRally.tick >= rallyCooldownTicks)) {
          const { x, y, z } = player;
          const point: RallyPoint = { tick, at: { x, y, z } };
          if (beckonHandsFree(player, tick, command)) point.beckon = true;
          this.rallies[seat] = point;
        }
        if (entry.salute && tick - this.salutes[seat] >= saluteCooldownTicks &&
            saluteHandsFree(player, tick) &&
            !(command.reload || command.melee || command.mantle || command.grenade || command.smoke ||
              command.equip || command.interact || command.redeploy)) this.salutes[seat] = tick;
      } else {
        const { x, z, yaw, pitch, aim, fire, sprint, crouch, firstPerson, interact } = state.last;
        command = { ...idle(), x, z, yaw, pitch, aim, fire, sprint, crouch, firstPerson, interact };
      }
      const rally = this.rallies[seat];
      const saluting = saluteActive(this.salutes[seat], tick);
      if (rally?.beckon && (tick - rally.tick >= beckonDurationTicks || saluting || !beckonHandsFree(player, tick, command)))
        this.rallies[seat] = { tick: rally.tick, at: rally.at };
      if (saluting) command = { ...command, aim: false, fire: false };
      if (entry) state.last = command;
      commands.set(seat, command);
    }
    this.game.stepPlayers(commands);
    this.events.push(...this.game.events);
  }

  updateDue() { return this.game.tick % snapshotTicks === 0 || this.game.phase === "ended"; }
  ack(seat: Seat) { return this.inputs[seat].applied; }
  takeEvents() { return this.events.splice(0); }
  localSnapshot(seat: Seat) { return localSoldierSnapshot(this.game.players[seat]); }

  snapshot(): Snapshot {
    const g = this.game;
    const world = g.map.destruction!;
    const visible = (point: RallyPoint | null) => point && g.tick - point.tick < rallyVisibleTicks ? point : null;
    return {
      tick: g.tick, duration: g.duration, phase: g.phase, winner: g.winner, scores: g.scores,
      players: g.players.map(p => soldierSnapshot(p, g.tick)),
      sectors: g.sectors, projectiles: g.projectiles, grenades: g.grenades,
      smokeClouds: g.smokeClouds, charges: g.charges, flames: g.flames, gas: g.gas,
      mortars: g.mortars, reinforcements: g.reinforcements, emplacements: [...g.emplacements],
      salutes: [...this.salutes],
      rallies: [visible(this.rallies[0]), visible(this.rallies[1])],
      cover: {
        revision: world.revision,
        objects: Object.values(world.objects).filter(o => o.hp !== o.maxHp || o.stage !== 0)
          .map(({ id, hp, stage }) => ({ id, hp, stage })),
      },
    };
  }
}
