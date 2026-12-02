import { setCoverDamage } from "../destruction";
import type { Loadout } from "../loadouts";
import { supportHeight } from "../map";
import { advanceSoldierStride, type Command, type Game, type Soldier } from "../simulation";
import { coopMapRevision, coopProtocol, coopTickRate, reconnectMs, snapshotTicks, type RoundInput, type Presence, type RoomMessage,
  type Seat, type Snapshot } from "./protocol";
import { decodeSoldier, type LocalSoldierSnapshot } from "./soldier-snapshot";

export function applyCoopSnapshot(game: Game, snapshot: Snapshot, local: LocalSoldierSnapshot) {
  const { emplacements, cover, players, salutes, rallies, ...state } = snapshot;
  Object.assign(game, state);
  game.players = players.map(pose => decodeSoldier(pose, pose.id === game.localPlayerId ? local : undefined));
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
  state(packet: Extract<RoomMessage, { type: "state" }>, newRound: boolean): void;
  rematch(packet: Extract<RoomMessage, { type: "rematch" }>): void;
  reconnecting(): void;
  error(message: string): void;
};
const maxHistory = 16;
const retryIntervalMs = 1_000;
const handshakeMs = 5_000;

export class CoopClient {
  seat?: Seat;
  round = 0;
  private socket?: WebSocket;
  private token?: string;
  private retryUntil?: number;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private socketTimer?: ReturnType<typeof setTimeout>;
  private ready = false;
  private sequence = 0;
  private pending: RoundInput[] = [];
  private receivedAt = 0;
  private newestTick = -1;
  private lastEventId = 0;
  private ended = false;
  private closed = false;

  constructor(private endpoint: URL, private kit: Loadout, private callbacks: Callbacks) {
    try { this.token = sessionStorage.getItem(this.sessionKey) ?? undefined; } catch { /* In-memory reconnect remains available. */ }
    this.connect();
  }

  private get sessionKey() { return `sector-control.coop:${this.endpoint.href}`; }

  private saveToken(token?: string) {
    try {
      if (token) sessionStorage.setItem(this.sessionKey, token);
      else sessionStorage.removeItem(this.sessionKey);
    } catch { /* In-memory reconnect remains available. */ }
  }

  private connect() {
    const socket = this.socket = new WebSocket(this.endpoint);
    const resume = this.token;
    const remaining = this.retryUntil === undefined ? handshakeMs : this.retryUntil - Date.now();
    this.socketTimer = setTimeout(() => this.lost(socket), Math.max(0, Math.min(handshakeMs, remaining)));
    socket.addEventListener("open", () => {
      if (socket !== this.socket || this.closed) return;
      socket.send(JSON.stringify({ type: "join", version: coopProtocol, mapRevision: coopMapRevision, kit: this.kit, resume }));
    });
    socket.addEventListener("message", ({ data }) => {
      if (socket !== this.socket || this.closed) return;
      let packet: RoomMessage;
      try { packet = JSON.parse(data); }
      catch { this.fail("The test server sent an unreadable message."); return; }
      if (!packet || typeof packet !== "object") return;
      if (packet.type === "error") {
        this.fail(packet.message);
      } else if (packet.type === "waiting") {
        if (!resume) clearTimeout(this.socketTimer);
        this.token = packet.token;
        this.seat = packet.seat;
        this.sequence = packet.ack;
        if (!resume) this.callbacks.waiting(packet.seat);
      } else if (packet.type === "state" && this.seat !== undefined) {
        this.receiveState(socket, packet);
      } else if (packet.type === "rematch" && packet.round === this.round && this.ended) {
        this.callbacks.rematch(packet);
      }
    });
    socket.addEventListener("close", () => this.lost(socket));
  }

  private receiveState(socket: WebSocket, packet: Extract<RoomMessage, { type: "state" }>) {
    if (packet.round < this.round) return;
    const newRound = packet.round > this.round;
    if (newRound) {
      this.round = packet.round;
      this.newestTick = -1;
      this.lastEventId = 0;
      this.sequence = packet.ack;
      this.pending.length = 0;
    }
    const wasEnded = this.ended;
    this.ended = packet.state.phase === "ended";
    this.receivedAt = performance.now();
    if (!this.ready || wasEnded !== this.ended) {
      clearTimeout(this.socketTimer);
      if (!this.ready) this.saveToken(this.token);
      if (!this.ended) this.watchSnapshots(socket);
    }
    this.ready = true;
    this.retryUntil = undefined;
    if (packet.state.tick <= this.newestTick) return;
    this.newestTick = packet.state.tick;
    this.pending = this.pending.filter(input => input.sequence > packet.ack);
    const events = packet.events.filter(event => event.id > this.lastEventId);
    for (const event of events) this.lastEventId = Math.max(this.lastEventId, event.id);
    this.callbacks.state({ ...packet, events }, newRound);
  }

  private watchSnapshots(socket: WebSocket) {
    const timeout = 5_000;
    const remaining = timeout - (performance.now() - this.receivedAt);
    this.socketTimer = setTimeout(() => {
      if (socket !== this.socket || this.closed || this.ended) return;
      if (performance.now() - this.receivedAt >= timeout) this.lost(socket);
      else this.watchSnapshots(socket);
    }, remaining);
  }

  private lost(socket: WebSocket) {
    if (socket !== this.socket || this.closed) return;
    clearTimeout(this.socketTimer);
    this.socket = undefined;
    this.pending.length = 0;
    this.ready = false;
    socket.close();
    if (!this.token) {
      this.fail("The connection to the test room closed.");
      return;
    }
    if (this.retryUntil === undefined) {
      this.retryUntil = Date.now() + reconnectMs;
      this.callbacks.reconnecting();
    }
    const remaining = this.retryUntil - Date.now();
    if (remaining <= 0) {
      this.fail("Could not reconnect within 30 seconds.");
      return;
    }
    this.retryTimer = setTimeout(() => this.connect(), Math.min(retryIntervalMs, remaining));
  }

  private disconnect() {
    this.closed = true;
    this.saveToken();
    clearTimeout(this.retryTimer);
    clearTimeout(this.socketTimer);
    this.socket?.close();
  }

  private fail(message: string) {
    this.disconnect();
    this.callbacks.error(message);
  }

  leave() {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ type: "leave" }));
    this.disconnect();
  }

  rematch(kit: Loadout | null) {
    if (!this.ended || !this.ready || this.socket?.readyState !== WebSocket.OPEN || this.closed) return false;
    this.socket.send(JSON.stringify({ type: "rematch", round: this.round, kit }));
    return true;
  }

  input(command: Command, signals?: { salute: boolean; rally: boolean }) {
    if (!this.ready || this.socket?.readyState !== WebSocket.OPEN || this.closed || this.ended || this.socket.bufferedAmount > 8192) return;
    const yaw = Math.atan2(Math.sin(command.yaw), Math.cos(command.yaw));
    const message: RoundInput = { type: "input", round: this.round, sequence: ++this.sequence, command: { ...command, yaw } };
    if (signals?.salute) message.salute = true;
    if (signals?.rally) message.rally = true;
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
