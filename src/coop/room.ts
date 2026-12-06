import { recordShapes, type DestructionChange } from "../destruction";
import type { Loadout } from "../loadouts";
import { fortVauxMap } from "../fort-vaux-map";
import type { MapDefinition } from "../map";
import { HitHistory, rewindTicks } from "../lag-compensation";
import { Game, TestCollision, idle, type Command, type Event } from "../simulation";
import { coopSeats, coopTeamSize, coopTickRate, rallyCooldownTicks, rallyVisibleTicks,
  saluteCooldownTicks, snapshotTicks, SentCopies, wireChange, wireDrop, wireSnapshot, type CoopSetup, type Input, type RallyPoint, type Seat, type Snapshot, type WireSnapshot } from "./protocol";
import { beckonDurationTicks, beckonHandsFree, saluteActive, saluteHandsFree } from "./salute";
import { localSoldierSnapshot, soldierSnapshot } from "./soldier-snapshot";

const inputExpiresMs = 500;
export const coopNavigationChecks = 64;
export const coopNavigationSteps = 256;
const maxPendingInputs = 8;
// Inputs arrive at the tick rate and one is used per tick, so a backlog left
// by a lag spike would otherwise stay for the rest of the match as added
// input delay. Above this depth the two oldest are folded together each tick.
const steadyPendingInputs = 2;
// One-shot presses survive a fold; held state comes from the newer input.
const pressKeys = ["fire", "reload", "mantle", "grenade", "smoke", "melee", "interact",
  "deployGun", "packGun", "redeploy", "whistle"] as const;
export function foldInputs(older: Input, newer: Input): Input {
  const command: Command = { ...newer.command };
  for (const key of pressKeys) if (older.command[key]) command[key] = true;
  command.equip = newer.command.equip ?? older.command.equip;
  for (const key of ["artillery", "flare", "gasStrike", "loadout"] as const)
    if (!command[key] && older.command[key]) Object.assign(command, { [key]: older.command[key] });
  if (older.command.gasMask) command.gasMask = true;
  const input: Input = { ...newer, command };
  if (older.salute) input.salute = true;
  if (older.rally) input.rally = true;
  return input;
}
const inputState = () => ({
  pending: [] as Input[], received: 0, applied: 0, lastReceivedAt: -Infinity, last: idle(),
  // Ticks the player's screen trails the server, from their latest input.
  lag: 0,
  // Since the room opened, for src/coop/room-stats.ts.
  arrived: 0, folded: 0, backlogMax: 0,
});

export class CoopRoom {
  readonly game: Game;
  private readonly inputs = [inputState(), inputState()];
  private readonly salutes: [number, number] = [-saluteCooldownTicks, -saluteCooldownTicks];
  private readonly rallies: [RallyPoint | null, RallyPoint | null] = [null, null];
  private events: Event[] = [];
  // Every destruction change of the round, in order, for a player who joins
  // again (src/destruction.ts replayDestruction).
  readonly history: DestructionChange[] = [];
  // The same changes as sent, each serialized once (see historyJson).
  private readonly historyWire: string[] = [];
  private readonly sent = { cards: new SentCopies(), drops: new SentCopies() };
  readonly setup: CoopSetup;

  // map: the battlefield setup.map names (src/coop/maps.ts loads it).
  constructor(kits: readonly [Loadout, Loadout], seconds = 480,
    setup: CoopSetup = { map: "fort-vaux", tanks: false, rain: false, side: "blue" }, map: MapDefinition = fortVauxMap) {
    if (map.id !== setup.map) throw Error(`Room set up for ${setup.map} was given ${map.id}`);
    this.setup = setup;
    this.game = new Game(new TestCollision(map), true, seconds * coopTickRate, 12345,
      { difficulty: "regular" }, { map, humanPlayerIds: coopSeats, teamSize: coopTeamSize(map),
        tanks: setup.tanks, rain: setup.rain, humanTeam: setup.side });
    for (const seat of coopSeats) this.game.selectLoadout(this.game.players[seat], kits[seat]);
    // One Worker runs the whole battle on a 33 ms tick. Measured on Spring
    // Offensive at 32 a side (2026-12-06), rebuilding the route graph after
    // shellfire took 37% of the server's time in slices of up to 73 ms, and
    // these spikes held back both players' snapshots. A quarter of the rebuild
    // budget per tick, counted rather than timed, keeps ticks short. (Bots
    // deciding every other tick here made a reloaded guest fall behind at the
    // rematch in the browser test, so co-op keeps solo play's rule.)
    this.game.navigationChecks = coopNavigationChecks;
    this.game.navigationSteps = coopNavigationSteps;
    this.game.hitHistory = new HitHistory();
  }

  input(seat: Seat, input: Input, now: number) {
    const state = this.inputs[seat];
    if (input.sequence <= state.received) return;
    state.received = input.sequence;
    state.lastReceivedAt = now;
    state.arrived++;
    state.pending.push(input);
    state.backlogMax = Math.max(state.backlogMax, state.pending.length);
    if (state.pending.length > maxPendingInputs) this.fold(state);
  }

  private fold(state: ReturnType<typeof inputState>) {
    const pending = state.pending, older = pending.shift()!;
    pending[0] = foldInputs(older, pending[0]);
    state.folded++;
  }

  /** Running input counts for a seat; backlogMax restarts at each call. */
  inputCounts(seat: Seat) {
    const state = this.inputs[seat], counts = { arrived: state.arrived, folded: state.folded, backlogMax: state.backlogMax };
    state.backlogMax = state.pending.length;
    return counts;
  }

  /** Inputs waiting for a tick; more than a couple means added delay. */
  backlog(seat: Seat) { return this.inputs[seat].pending.length; }

  clearInput(seat: Seat) {
    const state = this.inputs[seat];
    state.pending.length = 0;
    state.applied = state.received;
    state.lastReceivedAt = -Infinity;
    state.last = idle();
    state.lag = 0;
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
      if (state.pending.length > steadyPendingInputs) this.fold(state);
      const entry = state.pending.shift();
      const tick = this.game.tick, player = this.game.players[seat];
      let command: Command;
      if (entry) {
        state.applied = entry.sequence;
        command = entry.command;
        // Shots this tick are fired at tick + 1.
        state.lag = rewindTicks(tick + 1, entry.view);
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
        const { x, z, yaw, pitch, aim, fire, sprint, crouch, prone, firstPerson, interact } = state.last;
        command = { ...idle(), x, z, yaw, pitch, aim, fire, sprint, crouch, prone, firstPerson, interact };
      }
      const rally = this.rallies[seat];
      const saluting = saluteActive(this.salutes[seat], tick);
      if (rally?.beckon && (tick - rally.tick >= beckonDurationTicks || saluting || !beckonHandsFree(player, tick, command)))
        this.rallies[seat] = { tick: rally.tick, at: rally.at };
      if (saluting) command = { ...command, aim: false, fire: false };
      if (entry) state.last = command;
      commands.set(seat, command);
      this.game.viewLag.set(seat, state.lag);
    }
    this.game.stepPlayers(commands);
    this.events.push(...this.game.events);
    for (const e of this.game.events) if (e.type === "destruction") {
      recordShapes(this.game.map, e.change);
      this.history.push(e.change);
      this.historyWire.push(JSON.stringify(wireChange(e.change)));
    }
  }

  /** The whole history in its wire form, for a player who joins again. */
  historyJson() { return "[" + this.historyWire.join(",") + "]"; }
  updateDue() { return this.game.tick % snapshotTicks === 0 || this.game.phase === "ended"; }
  ack(seat: Seat) { return this.inputs[seat].applied; }
  takeEvents() { return this.events.splice(0); }
  localSnapshot(seat: Seat) { return localSoldierSnapshot(this.game.players[seat]); }

  /** The next snapshot as sent: cards and still weapons only where they changed since the last. */
  publishSnapshot(): { snapshot: Snapshot; wire: WireSnapshot } {
    const snapshot = this.snapshot();
    return { snapshot, wire: wireSnapshot(snapshot, this.sent) };
  }

  snapshot(): Snapshot {
    const g = this.game;
    const { readyAt, missions, shells, reports, boundary } = g.artillery;
    const visible = (point: RallyPoint | null) => point && g.tick - point.tick < rallyVisibleTicks ? point : null;
    return {
      setup: this.setup, teamSize: g.teamSize,
      tick: g.tick, duration: g.duration, phase: g.phase, winner: g.winner, scores: g.scores,
      players: g.players.map(p => soldierSnapshot(p, g.tick)),
      sectors: g.sectors, projectiles: g.projectiles, grenades: g.grenades,
      smokeClouds: g.smokeClouds, charges: g.charges, flames: g.flames, gas: g.gas,
      weaponDrops: { list: g.weaponDrops.list.map(wireDrop), sequence: g.weaponDrops.sequence },
      mortars: g.mortars, reinforcements: g.reinforcements, stretchers: g.stretchers, emplacements: [...g.emplacements],
      flares: g.flares, fires: g.fires, offensive: g.offensive, rainSince: g.rainSince,
      tanks: { list: g.tanks.list, shells: g.tanks.shells },
      artillery: { readyAt, missions, shells, reports, boundary },
      world: g.map.destruction!.revision,
      salutes: [...this.salutes],
      rallies: [visible(this.rallies[0]), visible(this.rallies[1])],
    };
  }
}
