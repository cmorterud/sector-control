import { DurableObject } from "cloudflare:workers";
import { CoopRoom } from "../src/coop/room";
import { coopMapRevision, coopProtocol, coopSeats, coopTickRate, readClientMessage, roomPattern,
  type RoomMessage, type Seat } from "../src/coop/protocol";
import type { Loadout } from "../src/loadouts";

interface Env {
  COOP_ROOMS: DurableObjectNamespace<FortVauxRoom>;
  COOP_ORIGIN?: string;
  COOP_TEST_ROOM?: string;
  COOP_TEST_SECONDS?: string;
}
type Claim = { seat: Seat; kit: Loadout };
const claim = (socket: WebSocket): Claim | null => socket.deserializeAttachment();
const maxQueuedBytes = 512 * 1024;

export default {
  fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const room = url.pathname.match(/^\/coop\/([^/]+)$/)?.[1];
    if (!room || !roomPattern.test(room)) return new Response("Room not found", { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket required", { status: 426 });
    }
    const origin = request.headers.get("Origin");
    const localOrigin = origin === "http://127.0.0.1:5173" || origin === "http://localhost:5173" ||
      origin === "http://127.0.0.1:4173" || origin === "http://localhost:4173";
    // A live preview requires one explicit browser origin and a private test room.
    const allowed = env.COOP_ORIGIN
      ? origin === env.COOP_ORIGIN && (env.COOP_TEST_ROOM?.length ?? 0) >= 24 && room === env.COOP_TEST_ROOM
      : (url.hostname === "127.0.0.1" || url.hostname === "localhost") && localOrigin;
    if (!allowed) return new Response("Room unavailable", { status: 403 });
    return env.COOP_ROOMS.getByName(room).fetch(request);
  },
} satisfies ExportedHandler<Env>;

export class FortVauxRoom extends DurableObject<Env> {
  private room?: CoopRoom;
  private timer?: ReturnType<typeof setInterval>;
  private startedAt = 0;

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    const count = this.ctx.getWebSockets().length;
    if (count >= 2) {
      server.accept();
      this.send(server, { type: "error", message: "This test room is full." });
      server.close(1000, "Room full");
    } else {
      this.ctx.acceptWebSocket(server);
      if (!count) await this.ctx.storage.setAlarm(Date.now() + 15 * 60 * 1000);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket: WebSocket, data: string | ArrayBuffer) {
    const message = readClientMessage(data);
    const current = claim(socket);
    if (!message) {
      socket.close(1008, "Invalid message");
      return;
    }
    if (message.type === "input") {
      if (current) this.room?.input(current.seat, message, Date.now());
      return;
    }
    if (current) return;
    if (message.version !== coopProtocol || message.mapRevision !== coopMapRevision) {
      this.send(socket, { type: "error", message: "This client has a different game version. Refresh both tabs." });
      socket.close(1008, "Version mismatch");
      return;
    }
    const sockets = this.ctx.getWebSockets();
    const taken = sockets.map(other => claim(other)?.seat);
    const seat = coopSeats.find(id => !taken.includes(id));
    if (seat === undefined || this.room) {
      socket.close(1008, "Room full");
      return;
    }
    socket.serializeAttachment({ seat, kit: message.kit } satisfies Claim);
    this.send(socket, { type: "waiting", seat });
    const claims = sockets.map(claim);
    const first = claims.find(c => c?.seat === 0);
    const second = claims.find(c => c?.seat === 1);
    if (first && second) {
      try { this.start([first.kit, second.kit]); }
      catch (error) {
        console.error("Fort Vaux room failed to start", error);
        this.stop("The test room could not start.");
      }
    }
  }

  webSocketClose(socket: WebSocket) {
    if (claim(socket) && this.room) this.stop("A player left the test match.");
  }

  webSocketError(socket: WebSocket) {
    this.webSocketClose(socket);
  }

  alarm() {
    if (!this.room) this.stop("The waiting room expired. Open the test link again.");
  }

  private start(kits: [Loadout, Loadout]) {
    const seconds = Number(this.env.COOP_TEST_SECONDS);
    const shortLocalRound = !this.env.COOP_ORIGIN && Number.isInteger(seconds) && seconds >= 10 && seconds <= 480;
    this.room = new CoopRoom(kits, shortLocalRound ? seconds : undefined);
    this.startedAt = Date.now();
    this.publish(this.room);
    this.timer = setInterval(() => {
      try {
        const room = this.room!;
        const now = Date.now();
        const due = Math.floor((now - this.startedAt) * coopTickRate / 1000) - room.game.tick;
        for (let i = 0; i < Math.min(4, due); i++) {
          room.step(now);
          if (room.updateDue()) this.publish(room);
          if (room.game.phase === "ended") {
            this.stop();
            break;
          }
        }
      } catch (error) {
        console.error("Fort Vaux room tick failed", error);
        this.stop("The test match was interrupted.");
      }
    }, 1000 / coopTickRate);
  }

  private publish(room: CoopRoom) {
    const state = room.snapshot();
    const events = room.takeEvents();
    // Encode the shared snapshot once. Only the per-seat acknowledgement differs.
    const body = JSON.stringify({ type: "state", state, events }).slice(0, -1);
    for (const socket of this.ctx.getWebSockets()) {
      const seat = claim(socket)?.seat;
      if (seat !== undefined && socket.readyState === WebSocket.OPEN) {
        if (socket.bufferedAmount > maxQueuedBytes) {
          this.stop("A browser fell behind the live match.");
          return;
        }
        socket.send(body + ',"ack":' + room.ack(seat) + '}');
      }
    }
  }

  private send(socket: WebSocket, message: RoomMessage) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  private stop(message?: string) {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    this.room = undefined;
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (message) this.send(socket, { type: "error", message });
      socket.close(1000, "Room closed");
    }
  }
}
