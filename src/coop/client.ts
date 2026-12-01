import { setCoverDamage } from "../destruction";
import type { Loadout } from "../loadouts";
import { supportHeight } from "../map";
import { advanceSoldierStride, type Command, type Event, type Game, type Soldier } from "../simulation";
import { coopMapRevision, coopProtocol, coopTickRate, snapshotTicks, type Input, type RoomMessage,
  type Seat, type Snapshot } from "./protocol";

export function applyCoopSnapshot(game: Game, snapshot: Snapshot) {
  const { emplacements, cover, ...state } = snapshot;
  Object.assign(game, state);
  game.emplacements = new Map(emplacements);
  const world = game.map.destruction!;
  if (world.revision === cover.revision) return;
  // Fort Vaux uses finite, authored timber cover. A cumulative list lets a
  // client catch up after it skips snapshots, without replaying old effects.
  const changed = cover.objects.filter(change => {
    const object = world.objects[change.id];
    if (!object || (object.stage === change.stage && object.hp === change.hp)) return false;
    setCoverDamage(game.map, object, change);
    return true;
  });
  world.revision = cover.revision;
  if (changed.length) game.collision.updateWorld?.({
    revision: cover.revision, kind: "network", geometry: true, at: { x: 0, y: 0, z: 0 },
    crater: null, terrain: [], patches: [], objects: changed,
  });
}

type Callbacks = {
  waiting(seat: Seat): void;
  state(snapshot: Snapshot, events: Event[]): void;
  error(message: string): void;
};
const maxHistory = 16;

export class CoopClient {
  seat?: Seat;
  private readonly socket: WebSocket;
  private sequence = 0;
  private pending: Input[] = [];
  private receivedAt = 0;
  private newestTick = -1;
  private lastEventId = 0;
  private ended = false;

  constructor(endpoint: URL, kit: Loadout, callbacks: Callbacks) {
    this.socket = new WebSocket(endpoint);
    const failure = (message: string) => {
      if (this.ended) return;
      this.ended = true;
      this.socket.close();
      callbacks.error(message);
    };
    this.socket.addEventListener("open", () => {
      this.socket.send(JSON.stringify({ type: "join", version: coopProtocol, mapRevision: coopMapRevision, kit }));
    });
    this.socket.addEventListener("message", ({ data }) => {
      let packet: RoomMessage;
      try { packet = JSON.parse(data); }
      catch { failure("The test server sent an unreadable message."); return; }
      if (!packet || typeof packet !== "object") return;
      if (packet.type === "error") {
        failure(packet.message);
      } else if (packet.type === "waiting") {
        this.seat = packet.seat;
        callbacks.waiting(packet.seat);
      } else if (packet.type === "state" && this.seat !== undefined && packet.state.tick > this.newestTick) {
        this.newestTick = packet.state.tick;
        this.receivedAt = performance.now();
        this.pending = this.pending.filter(input => input.sequence > packet.ack);
        this.ended = packet.state.phase === "ended";
        const events = packet.events.filter(event => event.id > this.lastEventId);
        for (const event of events) this.lastEventId = Math.max(this.lastEventId, event.id);
        callbacks.state(packet.state, events);
      }
    });
    this.socket.addEventListener("close", () => failure("The connection to the test room closed."));
  }

  close() {
    this.ended = true;
    this.socket.close();
  }

  input(command: Command) {
    if (this.socket.readyState !== WebSocket.OPEN || this.ended || this.socket.bufferedAmount > 8192) return;
    const yaw = Math.atan2(Math.sin(command.yaw), Math.cos(command.yaw));
    const message: Input = { type: "input", sequence: ++this.sequence, command: { ...command, yaw } };
    this.socket.send(JSON.stringify(message));
    this.pending.push(message);
    if (this.pending.length > maxHistory) this.pending.shift();
  }

  alpha(now: number) {
    return Math.max(0, Math.min(1, (now - this.receivedAt) * coopTickRate / (1000 * snapshotTicks)));
  }

  predict(game: Game, yaw: number, pitch: number, firstPerson: boolean): Soldier | undefined {
    const base = game.localPlayer;
    if (base.hp <= 0 || base.mantle || base.hop || base.fall || base.melee || base.mountedGun !== undefined) return;
    const player = { ...base, yaw, pitch, command: { ...base.command, firstPerson } };
    const movement = { tick: game.tick, map: game.map, collision: game.collision, rain: game.rain, rainSince: game.rainSince };
    for (const { command } of this.pending.slice(0, 8)) {
      if (command.mantle || command.melee || !!command.crouch !== player.crouched) break;
      movement.tick++;
      advanceSoldierStride(movement, player, command);
      player.y = supportHeight(player.x, player.z, movement.map, player.y + 0.23, .45);
    }
    return player;
  }
}
