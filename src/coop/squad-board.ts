import { readSquadList, squadPhaseLabel, type SquadListing } from "./squads";
import { coopSeats } from "./protocol";

// The landing page's "Join a squad" board: open squads with a free seat,
// read from the Worker's lobby (worker/squad-lobby.ts) every 30 seconds.
// Each squad's ping is timed once per page with its setup lookup, which is
// answered by the room object itself, wherever Cloudflare placed it.
export type SquadNames = (listing: SquadListing) => { map: string; side: string; href: string } | undefined;
const refreshMs = 30_000;
const pingedRooms = 6;

const escape = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function squadBoardHTML(raiseHref: string) {
  return `<section class="squad-board" id="squad-board" aria-labelledby="squad-board-title" hidden>
    <h2 id="squad-board-title">Join a squad</h2>
    <p class="squad-board-lead">Open co-op squads with a free place. You join on their side and battlefield.</p>
    <ul class="squad-list" id="squad-list"></ul>
    <p class="squad-empty" id="squad-empty" hidden>No open squads right now. <a href="${escape(raiseHref)}">Raise one</a> and it appears here for others to join.</p>
  </section>`;
}

/** Fills the board and keeps it fresh until the page leaves the landing; returns a stop function. */
export function runSquadBoard(root: ParentNode, endpoint: string, names: SquadNames): () => void {
  const board = root.querySelector<HTMLElement>("#squad-board");
  if (!board) return () => {};
  const pings = new Map<string, number | null>();
  let timer: ReturnType<typeof setTimeout> | undefined, stopped = false;
  const ping = async (room: string) => {
    if (pings.has(room)) return;
    pings.set(room, null);
    const started = performance.now();
    try {
      const response = await fetch(new URL(`/coop/${room}/setup`, endpoint), { cache: "no-store" });
      if (response.ok) pings.set(room, Math.round(performance.now() - started));
    } catch { /* no ping shown */ }
  };
  const draw = (squads: SquadListing[]) => {
    const list = board.querySelector<HTMLElement>("#squad-list")!;
    const rows = squads.flatMap(squad => {
      const named = names(squad);
      if (!named) return [];
      const ms = pings.get(squad.room);
      return [`<li class="squad-row"><span class="squad-map">${escape(named.map)}</span><span class="squad-side">${escape(named.side)}</span>` +
        `<span class="squad-players">${squad.players} of ${coopSeats.length} soldiers</span><span class="squad-phase">${squadPhaseLabel(squad.phase)}</span>` +
        `<span class="squad-ping">${typeof ms === "number" ? `${ms} ms` : ""}</span>` +
        `<a class="secondary squad-join" href="${escape(named.href)}">Join</a></li>`];
    });
    list.innerHTML = rows.join("");
    board.querySelector<HTMLElement>("#squad-empty")!.hidden = rows.length > 0;
    board.hidden = false;
  };
  const refresh = async () => {
    if (stopped || !board.isConnected) return;
    try {
      const response = await fetch(new URL("/coop-squads", endpoint), { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const { squads } = readSquadList(await response.json());
      draw(squads);
      const fresh = squads.slice(0, pingedRooms).filter(s => !pings.has(s.room));
      if (fresh.length) { await Promise.all(fresh.map(s => ping(s.room))); draw(squads); }
    } catch { /* the board stays as it was (hidden until a first answer) */ }
    if (!stopped && board.isConnected) timer = setTimeout(refresh, refreshMs);
  };
  void refresh();
  return () => { stopped = true; clearTimeout(timer); };
}
