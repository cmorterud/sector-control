import { DurableObject } from "cloudflare:workers";
import { InputRate } from "../src/coop/input-rate";
import { CoopRoom } from "../src/coop/room";
import { RoomStatsWindow, summarizeWindows } from "../src/coop/room-stats";
import { loadCoopMap } from "../src/coop/maps";
import type { MapDefinition } from "../src/map";
import { coopMapNames, coopMapRevision, encodeState, coopProtocol, coopSeats, coopTickRate, readClientMessage, reconnectMs, roomPattern, wireChange, wireEvents, wireSnapshot, allCopies,
  type CoopMapId, type CoopSetup, type Join, type Pings, type Presence, type Rematch, type RoomMessage, type RoomStats, type Seat } from "../src/coop/protocol";
import type { Loadout } from "../src/loadouts";
import { leaderboardRequest, type BoardEnv } from "./leaderboard";
import { warOfficeRequest, type WarOfficeEnv } from "./war-office";
import { countsTotal, emptyCounts, reportEveryMs, tallyEvent } from "../src/war-tally";
export { TrainingBoard } from "./leaderboard";
export { WarOffice } from "./war-office";

interface Env extends BoardEnv, WarOfficeEnv {
  COOP_ROOMS: DurableObjectNamespace<FortVauxRoom>;
  COOP_ORIGIN?: string;
  COOP_TEST_ROOM?: string;
  COOP_TEST_SECONDS?: string;
  // Local test rooms only: how long a dropped seat is held (default 30 s).
  COOP_TEST_RETURN_SECONDS?: string;
}
type Claim = { seat: Seat; kit: Loadout; lobbyUntil: number; token: string; setup: CoopSetup };
type Pending = { joinBy: number; lobbyUntil: number };
type Connection = Claim | Pending;
// history: the next state for this player carries the round's destruction so
// far; slack: how many more queued bytes that large message may leave behind;
// profileUntil: the player is recording a profile, so gets the room's stats.
type PlayerSession = { claim: Claim; rate: InputRate; socket?: WebSocket; returnBy?: number; ping?: number;
  history?: boolean; slack?: number; profileUntil?: number };
// A recording client says so every half second; a stopped one soon gets plain snapshots again.
const profileHoldMs = 3_000;
// The stats endpoint keeps five minutes of one-second windows; the log gets a line a minute.
const keptWindows = 300, logEveryWindows = 60;
const attached = (socket: WebSocket): Connection | null => socket.deserializeAttachment();
const joinTimeoutMs = 5_000;
const lobbyTimeoutMs = 15 * 60 * 1000;
const rematchTimeoutMs = 60_000;
const maxPending = 2;
const maxQueuedBytes = 512 * 1024;

// The live test room, plus sibling rooms for the pipeline's live co-op test
// (<room>-ci) and its co-op profiling run (<room>-profile), so CI never joins
// a round real players are in, and the two pipelines never join each other's.
// All need the private room code.
function liveRoom(env: Env, room: string) {
  const test = env.COOP_TEST_ROOM ?? "";
  return test.length >= 24 && (room === test || room === `${test}-ci` || room === `${test}-profile`);
}

export default {
  async fetch(request: Request, env: Env) {
    const board = await leaderboardRequest(request, env);
    if (board) return board;
    const tally = await warOfficeRequest(request, env);
    if (tally) return tally;
    const url = new URL(request.url);
    // GET /coop/<room>/stats: how the room is keeping up. Knowing the private
    // room code is the key, as it is for joining; it shows timings and counts only.
    const statsRoom = url.pathname.match(/^\/coop\/([^/]+)\/stats$/)?.[1];
    if (statsRoom && request.method === "GET") {
      const allowed = env.COOP_ORIGIN ? liveRoom(env, statsRoom)
        : url.hostname === "127.0.0.1" || url.hostname === "localhost";
      if (!allowed || !roomPattern.test(statsRoom)) return new Response("Room not found", { status: 404 });
      return env.COOP_ROOMS.getByName(statsRoom).fetch(request);
    }
    const [, room, setup] = url.pathname.match(/^\/coop\/([^/]+)(\/setup)?$/) ?? [];
    if (!room || !roomPattern.test(room)) return new Response("Room not found", { status: 404 });
    if (!setup && request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket required", { status: 426 });
    }
    if (setup && request.method !== "GET") return new Response("Method not allowed", { status: 405 });
    const origin = request.headers.get("Origin");
    const localOrigin = origin === "http://127.0.0.1:5173" || origin === "http://localhost:5173" ||
      origin === "http://127.0.0.1:4173" || origin === "http://localhost:4173";
    // A live preview requires one explicit browser origin and a private test room.
    const allowed = env.COOP_ORIGIN
      ? origin === env.COOP_ORIGIN && liveRoom(env, room)
      : (url.hostname === "127.0.0.1" || url.hostname === "localhost") && localOrigin;
    if (!allowed) return new Response("Room unavailable", { status: 403 });
    if (!setup) return env.COOP_ROOMS.getByName(room).fetch(request);
    // What the room is fighting, so an invite page opened without it (or on
    // another battlefield or side) can follow before anyone picks a kit.
    const answer = await env.COOP_ROOMS.getByName(room).currentSetup();
    return Response.json({ setup: answer }, { headers: { "Access-Control-Allow-Origin": origin!, "Cache-Control": "no-store", Vary: "Origin" } });
  },
} satisfies ExportedHandler<Env>;

export class FortVauxRoom extends DurableObject<Env> {
  private room?: CoopRoom;
  private stats = new RoomStatsWindow(Date.now());
  // Since this room object last started (Cloudflare may restart it when idle).
  private recent: (RoomStats & { at: string })[] = [];
  private windowCount = 0;
  private totals = { since: new Date().toISOString(), joins: 0, rounds: 0, publishes: 0, fellBehind: 0,
    rejects: {} as Record<string, number>, errors: {} as Record<string, number> };
  // Battlefields this room has loaded, by id.
  private maps: Partial<Record<CoopMapId, MapDefinition>> = {};
  private sessions?: [PlayerSession, PlayerSession];
  private timer?: ReturnType<typeof setInterval>;
  private rematchTimer?: ReturnType<typeof setTimeout>;
  private rematchUntil = 0;
  private nextKits: [Loadout | null, Loadout | null] = [null, null];
  private round = 0;
  private startedAt = 0;
  private tally = emptyCounts();
  private tallySentAt = Date.now();

  /** The battlefield, tanks, rain and side of the round or of the player waiting in the lobby. */
  currentSetup(): CoopSetup | null {
    return this.room?.setup ?? this.lobbySockets(Date.now())
      .flatMap(({ state }) => "seat" in state && state.setup ? [state.setup] : [])[0] ?? null;
  }

  async fetch(request: Request) {
    if (new URL(request.url).pathname.endsWith("/stats")) return Response.json(this.report(), { headers: { "Cache-Control": "no-store" } });
    const [client, server] = Object.values(new WebSocketPair());
    const now = Date.now();
    const lobby = this.lobbySockets(now);
    const pending = lobby.filter(({ state }) => "joinBy" in state).length;
    const full = !this.room && lobby.length - pending >= coopSeats.length;
    if (full || pending >= maxPending) {
      server.accept();
      this.reject(server, full ? "This test room is full." : "The room is handling other joins. Try again shortly.");
    } else {
      this.ctx.acceptWebSocket(server);
      const lobbyUntil = lobby[0]?.state.lobbyUntil ?? now + lobbyTimeoutMs;
      server.serializeAttachment({ joinBy: now + joinTimeoutMs, lobbyUntil } satisfies Pending);
      await this.scheduleLobbyAlarm(now);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer) {
    if (socket.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    const current = attached(socket);
    if (!current || !Number.isFinite(current.lobbyUntil)) {
      this.reject(socket, "This test room was restarted. Open the test link again.");
      return;
    }
    if ("seat" in current) {
      const room = this.room;
      if (!room) {
        if (readClientMessage(data)?.type === "leave") socket.close(1000, "Left room");
        else this.reject(socket, "Wait for both players before sending input.");
        return;
      }
      const session = this.sessions?.[current.seat];
      if (session?.socket !== socket) return;
      if (!session.rate.take(now)) {
        this.reject(socket, "This connection exceeded the test room's input limit.");
        this.stop("A player exceeded the test room's input limit.");
        return;
      }
      const input = readClientMessage(data);
      if (input?.type === "input") {
        if (input.ping !== undefined) session.ping = input.ping;
        if (input.profile) session.profileUntil = now + profileHoldMs;
        if (room.game.phase === "playing" && input.round === this.round) room.input(current.seat, input, now);
      } else if (input?.type === "rematch") {
        if (room.game.phase === "ended" && input.round === this.round) this.readyForRematch(current.seat, input, now);
      } else if (input?.type === "leave") this.stop("Your teammate left the test room.");
      else this.reject(socket, "Invalid input for the test room.");
      return;
    }
    if (now >= current.lobbyUntil || now >= current.joinBy) {
      this.reject(socket, "The join timed out. Open the test link again.");
      return;
    }
    const message = readClientMessage(data);
    if (message?.type !== "join") {
      this.reject(socket, "A valid join is required before entering the test room.");
      return;
    }
    if (message.version !== coopProtocol) {
      this.reject(socket, "This client has a different game version. Refresh both tabs.");
      return;
    }
    const map = this.maps[message.setup.map] ??= await loadCoopMap(message.setup.map);
    if (socket.readyState !== WebSocket.OPEN) return;
    if (message.mapRevision !== coopMapRevision(map)) {
      this.reject(socket, "This client has a different game version. Refresh both tabs.");
      return;
    }
    // Everyone in a room fights on the battlefield and side its first player chose.
    const roomSetup = this.currentSetup();
    if (roomSetup && (roomSetup.map !== map.id || roomSetup.side !== message.setup.side)) {
      this.send(socket, { type: "error", setup: roomSetup,
        message: roomSetup.map !== map.id ? `Your teammate is fighting at ${coopMapNames[roomSetup.map]}. Opening that battlefield…`
          : "Your teammate picked the other side. Joining them…" });
      socket.close(1008, "Room policy");
      return;
    }
    if (message.resume !== undefined || this.room) {
      this.rejoin(socket, message, now);
      await this.scheduleLobbyAlarm(now);
      return;
    }
    const lobby = this.lobbySockets(now);
    const players = lobby.flatMap(({ socket, state }) => "seat" in state ? [{ socket, claim: state }] : []);
    const seat = coopSeats.find(id => !players.some(player => player.claim.seat === id));
    if (seat === undefined) {
      this.reject(socket, "This test room is full.");
      return;
    }
    const player = { seat, kit: message.kit, lobbyUntil: current.lobbyUntil, token: crypto.randomUUID(),
      setup: players[0]?.claim.setup ?? message.setup } satisfies Claim;
    socket.serializeAttachment(player);
    this.send(socket, { type: "waiting", seat, token: player.token, ack: 0 });
    this.totals.joins++;
    players.push({ socket, claim: player });
    const first = players.find(p => p.claim.seat === 0);
    const second = players.find(p => p.claim.seat === 1);
    if (first && second) {
      for (const other of lobby)
        if (other.socket !== socket && "joinBy" in other.state) this.reject(other.socket, "This test room is full.");
      try {
        this.sessions = [{ ...first, rate: new InputRate(now) }, { ...second, rate: new InputRate(now) }];
        this.start([first.claim.kit, second.claim.kit], first.claim.setup);
      }
      catch (error) {
        this.countError("start", error);
        this.stop("The test room could not start.");
      }
    }
    await this.scheduleLobbyAlarm(now);
  }

  webSocketClose(socket: WebSocket) {
    const session = this.sessions?.find(player => player.socket === socket);
    if (session) this.drop(session);
  }

  webSocketError(socket: WebSocket) {
    this.webSocketClose(socket);
  }

  async alarm() {
    await this.scheduleLobbyAlarm(Date.now());
  }

  private rejoin(socket: WebSocket, message: Join, now: number) {
    const room = this.room;
    const session = this.sessions?.find(player => player.claim.token === message.resume);
    if (session) session.history = true;
    if (!room || !session || (session.returnBy !== undefined && now >= session.returnBy)) {
      this.reject(socket, message.resume ? "Your previous match is no longer available." : "This test room is already playing.");
      return;
    }
    const previous = session.socket;
    session.socket = socket;
    session.returnBy = undefined;
    session.ping = undefined;
    const { seat, token } = session.claim;
    room.clearInput(seat);
    socket.serializeAttachment(session.claim);
    if (previous?.readyState === WebSocket.OPEN) this.reject(previous, "You rejoined this seat in another connection.");
    this.send(socket, { type: "waiting", seat, token, ack: room.ack(seat) });
    if (room.game.phase === "ended") {
      session.history = false;
      const snapshot = room.snapshot();
      this.send(socket, { type: "state", round: this.round, state: wireSnapshot(snapshot), copies: allCopies(snapshot),
        local: room.localSnapshot(seat), ack: room.ack(seat), connected: this.connected(), pings: this.pings(), events: [],
        history: room.history.map(wireChange) });
      this.readyForRematch(seat, { type: "rematch", round: this.round, kit: this.nextKits[seat] }, now);
    }
  }

  private drop(session: PlayerSession) {
    session.socket = undefined;
    session.ping = undefined;
    session.returnBy = Date.now() + this.returnMs();
    this.room?.clearInput(session.claim.seat);
    if (this.room?.game.phase === "ended" && this.rematchUntil) {
      this.publishRematch();
      this.scheduleRematchExpiry();
    }
  }

  // A software-rendered CI browser can take longer than 30 s to rebuild a big
  // battlefield after a tab reload, so a local test room may hold the seat longer.
  private returnMs() {
    const seconds = Number(this.env.COOP_TEST_RETURN_SECONDS);
    return !this.env.COOP_ORIGIN && Number.isInteger(seconds) && seconds >= 30 && seconds <= 120 ? seconds * 1000 : reconnectMs;
  }

  private connected(): Presence {
    const [host, guest] = this.sessions!;
    return [host.socket?.readyState === WebSocket.OPEN, guest.socket?.readyState === WebSocket.OPEN];
  }

  private pings(): Pings {
    const [host, guest] = this.sessions!;
    return [host.ping ?? null, guest.ping ?? null];
  }

  private publishRematch() {
    const connected = this.connected();
    const ready: Presence = [this.nextKits[0] !== null, this.nextKits[1] !== null];
    for (const player of this.sessions!) if (player.socket) {
      this.send(player.socket, { type: "rematch", round: this.round, connected, ready,
        kit: this.nextKits[player.claim.seat] });
    }
  }

  private readyForRematch(seat: Seat, { kit }: Rematch, now: number) {
    if (now >= this.rematchUntil || this.sessions!.some(player => player.returnBy !== undefined && now >= player.returnBy)) {
      this.stop("The rematch lobby closed. Open the invite again to start a new round.");
      return;
    }
    this.nextKits[seat] = kit;
    const [first, second] = this.nextKits;
    if (first && second && this.connected().every(Boolean)) {
      try { this.start([first, second], this.room!.setup); }
      catch (error) {
        this.countError("rematch start", error);
        this.stop("The rematch could not start.");
      }
    } else {
      this.publishRematch();
      this.scheduleRematchExpiry();
    }
  }

  private scheduleRematchExpiry() {
    clearTimeout(this.rematchTimer);
    const deadline = Math.min(this.rematchUntil, ...this.sessions!.map(player => player.returnBy ?? Infinity));
    // The private room keeps the final score and seat tokens in memory for this
    // bounded intermission. No simulation steps or periodic snapshots run here.
    this.rematchTimer = setTimeout(() => this.stop("The rematch lobby closed. Open the invite again to start a new round."),
      Math.max(0, deadline - Date.now()));
  }

  private lobbySockets(now: number) {
    return this.ctx.getWebSockets().flatMap(socket => {
      if (socket.readyState !== WebSocket.OPEN) return [];
      const state = attached(socket);
      if (!state || !Number.isFinite(state.lobbyUntil) || ("seat" in state && !state.token)) {
        this.reject(socket, "This test room was restarted. Open the test link again.");
      } else if ("seat" in state && this.room) {
        return [];
      } else if (now >= state.lobbyUntil) {
        this.reject(socket, "The waiting room expired. Open the test link again.");
      } else if ("joinBy" in state && now >= state.joinBy) {
        this.reject(socket, "The join timed out. Open the test link again.");
      } else {
        return [{ socket, state }];
      }
      return [];
    });
  }

  private async scheduleLobbyAlarm(now: number) {
    const next = Math.min(...this.lobbySockets(now).map(({ state }) =>
      "joinBy" in state ? Math.min(state.joinBy, state.lobbyUntil) : state.lobbyUntil));
    if (Number.isFinite(next)) await this.ctx.storage.setAlarm(next);
    else await this.ctx.storage.deleteAlarm();
  }

  private start(kits: [Loadout, Loadout], setup: CoopSetup) {
    clearTimeout(this.rematchTimer);
    this.rematchUntil = 0;
    this.nextKits = [null, null];
    this.round++;
    this.totals.rounds++;
    const seconds = Number(this.env.COOP_TEST_SECONDS);
    const shortLocalRound = !this.env.COOP_ORIGIN && Number.isInteger(seconds) && seconds >= 10 && seconds <= 480;
    this.room = new CoopRoom(kits, shortLocalRound ? seconds : undefined, setup, this.maps[setup.map]);
    this.startedAt = Date.now();
    this.stats = new RoomStatsWindow(this.startedAt);
    this.publish(this.room);
    this.timer = setInterval(() => {
      try {
        const room = this.room!;
        const now = Date.now();
        if (this.sessions?.some(p => p.returnBy !== undefined && now >= p.returnBy)) {
          this.stop("A player did not reconnect within 30 seconds.");
          return;
        }
        const due = Math.floor((now - this.startedAt) * coopTickRate / 1000) - room.game.tick;
        const steps = Math.max(0, Math.min(4, due));
        this.stats.timer(now, steps, Math.max(0, due - steps));
        for (let i = 0; i < steps; i++) {
          room.step(now);
          if (room.updateDue()) this.publish(room);
          if (room.game.phase === "ended") {
            clearInterval(this.timer);
            this.timer = undefined;
            this.sendTally();
            console.log(JSON.stringify({ coopRoom: this.status(), roundEnded: summarizeWindows(this.recent), totals: this.totals }));
            this.rematchUntil = Date.now() + rematchTimeoutMs;
            this.publishRematch();
            this.scheduleRematchExpiry();
            break;
          }
        }
      } catch (error) {
        this.countError("tick", error);
        this.stop("The test match was interrupted.");
      }
    }, 1000 / coopTickRate);
  }

  private publish(room: CoopRoom) {
    const sessions = this.sessions!;
    for (const session of sessions) {
      const socket = session.socket;
      if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount > maxQueuedBytes + (session.slack ?? 0)) {
        this.drop(session);
        this.totals.fellBehind++;
        socket.close(1013, "Connection fell behind");
      }
    }
    const { snapshot: state, wire } = room.publishSnapshot();
    const events = room.takeEvents();
    try { for (const e of events) tallyEvent(this.tally, e); } catch { /* The tally never stops a match. */ }
    if (Date.now() - this.tallySentAt >= reportEveryMs) this.sendTally();
    const connected = this.connected();
    const pings = this.pings();
    // Serialize the common presentation state once. Only the owner receives
    // their private movement and HUD details and input acknowledgement.
    const body = '{"type":"state","round":' + this.round + ',"state":' + encodeState(wire) +
      ',"events":' + JSON.stringify(wireEvents(events)) + ',"connected":' + JSON.stringify(connected) + ',"pings":' + JSON.stringify(pings);
    const now = Date.now();
    // Once a second, the room's stats ride along to players recording a profile.
    let stats = "";
    if (this.stats.due(now)) {
      const window = this.stats.take(now, [room.inputCounts(0), room.inputCounts(1)], state.players.length, state.projectiles.length);
      this.keep(window, now);
      if (sessions.some(session => (session.profileUntil ?? 0) > now)) stats = ',"server":' + JSON.stringify(window);
    }
    let historyBytes = 0;
    for (const session of sessions) {
      const { claim: { seat }, socket } = session;
      if (socket?.readyState === WebSocket.OPEN) {
        this.stats.buffered(seat, socket.bufferedAmount);
        let history = "";
        if (session.history) {
          history = ',"history":' + room.historyJson() + ',"copies":' + encodeState(allCopies(state));
          session.history = false;
          session.slack = history.length;
          historyBytes += history.length;
        }
        const extra = (session.profileUntil ?? 0) > now ? stats : "";
        socket.send(body + history + extra + ',"local":' + JSON.stringify(room.localSnapshot(seat)) + ',"ack":' + room.ack(seat) + '}');
      }
    }
    this.stats.publish(body.length, events.length, historyBytes);
    this.totals.publishes++;
  }

  private send(socket: WebSocket, message: RoomMessage) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  private reject(socket: WebSocket, message: string) {
    this.totals.rejects[message] = (this.totals.rejects[message] ?? 0) + 1;
    this.send(socket, { type: "error", message });
    socket.close(1008, "Room policy");
  }

  private countError(where: string, error: unknown) {
    console.error(`Co-op room ${where} failed`, error);
    const key = `${where}: ${String(error).slice(0, 120)}`;
    this.totals.errors[key] = (this.totals.errors[key] ?? 0) + 1;
  }

  // A second of the room's numbers: kept for /stats, and a minute's summary
  // goes to the Worker's log (wrangler tail, or Workers Logs in the dashboard).
  private keep(window: RoomStats, now: number) {
    this.recent.push({ at: new Date(now).toISOString(), ...window });
    if (this.recent.length > keptWindows) this.recent.shift();
    if (++this.windowCount % logEveryWindows === 0)
      console.log(JSON.stringify({ coopRoom: this.status(), lastMinute: summarizeWindows(this.recent.slice(-logEveryWindows)) }));
  }

  private status() {
    const room = this.room;
    return {
      round: this.round, map: room?.setup.map ?? null, side: room?.setup.side ?? null, phase: room?.game.phase ?? "lobby",
      tick: room?.game.tick ?? 0, teamSize: room?.game.teamSize ?? 0,
      playersConnected: this.sessions ? this.connected().filter(Boolean).length : 0,
      pings: this.sessions ? this.pings() : [null, null],
      profiling: this.sessions?.map(session => (session.profileUntil ?? 0) > Date.now()) ?? [false, false],
    };
  }

  private report() {
    return {
      now: new Date().toISOString(), ...this.status(),
      lastMinute: summarizeWindows(this.recent.slice(-logEveryWindows)),
      lastFiveMinutes: summarizeWindows(this.recent),
      totals: this.totals,
      note: "One-second windows from this room's Worker. Its clock stands still while code runs, so a room short of CPU shows fewer than 30 ticks a second and ticks owed. CPU time per request is on the Cloudflare dashboard (Workers > sector-control-coop > Metrics).",
      windows: this.recent,
    };
  }

  // The room ran this battle itself, so it reports to the War Office
  // (worker/war-office.ts) for its players: guests' browsers don't.
  // A missing binding, an outage or a slow War Office drops the counts and
  // never reaches the match: nothing here throws or is awaited.
  private sendTally() {
    this.tallySentAt = Date.now();
    if (countsTotal(this.tally) === 0) return;
    const counts = this.tally;
    this.tally = emptyCounts();
    try {
      this.ctx.waitUntil(Promise.resolve(this.env.WAR_OFFICE?.getByName("war").addFromRoom(counts))
        .catch(error => console.warn("War Office report dropped", error)));
    } catch (error) {
      console.warn("War Office report dropped", error);
    }
  }

  private stop(message?: string) {
    this.sendTally();
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    clearTimeout(this.rematchTimer);
    this.rematchUntil = 0;
    this.round = 0;
    this.room = undefined;
    this.sessions = undefined;
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (message) this.send(socket, { type: "error", message });
      socket.close(1000, "Room closed");
    }
  }
}
