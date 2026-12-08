// The match intro: how every battle opens. A title card names the place, the
// date and the armies; the camera flies the line of objectives from the
// enemy's end back to yours, naming each; then it drops into your soldier's
// eyes while a count runs down, and the whistle hands you the battle.
//
// Everything here is a pure function of the match and the seconds since it
// began, so co-op players see the same shot at the same moment and a player
// who arrives late simply finds it over. Where the match has a zero hour
// bombardment (src/zero-hour.ts) the intro fills that wait; elsewhere the
// match stands to while it plays (Game's standTo option): nobody moves and no
// clock runs until the count ends.
import { factions, factionFor } from "./loadouts";
import { phaseSpawn } from "./offensive";
import { setting } from "./soldier-record";
import type { MapDefinition, Vec } from "./map";
import type { Game, Team } from "./simulation";
import type { FilmShot, V3 } from "./showcase-director";
import { introRules, standToSeconds } from "./stand-to";

export { introRules, standToSeconds, flightSeconds } from "./stand-to";

export type IntroSide = "ours" | "theirs" | "open";
export interface IntroStop extends Vec { y?: number; label: string; side: IntroSide }
export interface IntroTitle { place: string; date?: string; ours: string; theirs: string; mode: string }
export interface IntroPlan {
  /** Seconds from the start of the match until the player has control. */
  length: number;
  /** When the drop into the soldier's eyes begins. */
  dropAt: number;
  stops: IntroStop[];
  title: IntroTitle;
  orders: string;
  /** The opening is a zero hour bombardment: the whistle is the simulation's. */
  zeroHour: boolean;
  /** On an attack and defend map: whether the player's side attacks. */
  attacking: boolean | null;
}

/** Where the camera ends: the player's own view at the hand-over. */
export interface IntroHome { eye: V3; yaw: number; pitch: number; firstPerson: boolean }
export interface IntroScene {
  /** Height of the ground; NaN where there is none (an airship's sky). */
  ground(x: number, z: number): number;
  /** Nearest obstruction between two points, as a fraction of the way. */
  ray(from: V3, to: V3): number;
  /** Half the fought-over rectangle, centred on the origin. */
  extent: { x: number; z: number };
  /** Rooms under a roof (Fort Vaux): no flight over it, a push down the passage. */
  enclosed: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (t: number) => { const s = clamp(t, 0, 1); return s * s * s * (s * (s * 6 - 15) + 10); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const other = (team: Team): Team => team === "blue" ? "red" : "blue";

const modeName = (g: Pick<Game, "map" | "offensive" | "scoring">, team: Team) =>
  g.offensive ? (g.offensive.attacker === team ? "ATTACK" : "DEFEND")
  : g.scoring === "ctf" ? "CAPTURE THE FLAG"
  : g.scoring === "domination" ? "DOMINATION" : "CAPTURE";

const flagName = (s: { id: string; name?: string }) => s.name ?? `flag ${s.id}`;
function list(names: string[]) {
  const shown = names.slice(0, 3);
  const more = names.length > 3 ? ` and ${names.length - 3} more` : "";
  return shown.length <= 1 ? shown.join("") + more
    : more ? `${shown.join(", ")}${more}` : `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
}

/** The one line of orders under the flight. */
export function introOrders(g: Pick<Game, "map" | "offensive" | "scoring" | "sectors">, team: Team) {
  const o = g.offensive;
  if (o) {
    const first = o.phases[o.phase] ?? o.phases[0] ?? [];
    const names = first.map((i) => g.sectors[i]).filter((s) => !!s).map(flagName);
    const more = o.phases.length - 1 - o.phase > 0;
    return o.attacker === team
      ? `Take ${list(names)}${more ? ", then push on to the next line" : ""}.`
      : `Hold ${list(names)} against the attack.`;
  }
  if (g.scoring === "ctf") return "Bring the enemy's flag home to your own, and keep yours.";
  const names = g.sectors.map(flagName);
  return g.scoring === "domination" ? `Take and hold ${list(names)}.` : `Capture ${list(names)}.`;
}

// Objectives from the enemy's end of the field to yours, thinned to fit.
function objectives(g: Pick<Game, "map" | "offensive" | "sectors" | "ctf">, team: Team): IntroStop[] {
  const home = phaseSpawn(g.map, g.offensive?.phase ?? 0, team), away = phaseSpawn(g.map, g.offensive?.phase ?? 0, other(team));
  const ax = away.x - home.x, az = away.z - home.z, n = Math.hypot(ax, az) || 1;
  const along = (p: Vec) => ((p.x - home.x) * ax + (p.z - home.z) * az) / n;
  let stops: IntroStop[];
  if (g.ctf) {
    stops = g.ctf.flags.map((f) => ({ x: f.home.x, y: f.home.y, z: f.home.z, label: f.team === team ? "YOUR FLAG" : "THEIR FLAG", side: f.team === team ? "ours" : "theirs" }));
  } else {
    stops = g.sectors.map((s) => {
      const holder = s.owner ?? s.home ?? null;
      return { x: s.x, y: s.y, z: s.z, label: (s.name ?? `Flag ${s.id}`).toUpperCase(), side: holder === null ? "open" : holder === team ? "ours" : "theirs" };
    });
  }
  stops.sort((a, b) => along(b) - along(a));
  const room = introRules.maxStops - 1;
  if (stops.length > room) stops = Array.from({ length: room }, (_, i) => stops[Math.round((i * (stops.length - 1)) / (room - 1))]);
  return stops;
}

export function planIntro(g: Pick<Game, "map" | "offensive" | "sectors" | "ctf" | "scoring">, team: Team): IntroPlan {
  const where = setting(g.map);
  const zeroHour = !!g.offensive?.zeroHour;
  const length = zeroHour ? g.offensive!.zeroHour!.at / 30 : standToSeconds(g.map);
  return {
    length,
    dropAt: length - introRules.drop,
    stops: g.map.fort ? [] : objectives(g, team),
    title: {
      place: where.place,
      date: where.date,
      ours: factions[factionFor(g.map, team)].name,
      theirs: factions[factionFor(g.map, other(team))].name,
      mode: modeName(g, team),
    },
    orders: introOrders(g, team),
    zeroHour,
    attacking: g.offensive ? g.offensive.attacker === team : null,
  };
}

/**
 * Which way the soldier faces when the intro hands over: towards the nearest
 * objective his side doesn't hold, or else the enemy's lines, never a wall.
 */
export function facingYaw(g: Pick<Game, "map" | "offensive" | "sectors" | "ctf">, team: Team, at: Vec) {
  const wanted = objectives(g, team).filter((s) => s.side !== "ours")
    .sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0]
    ?? phaseSpawn(g.map, g.offensive?.phase ?? 0, other(team));
  return Math.atan2(wanted.x - at.x, -(wanted.z - at.z));
}

/** The player's own view, as the renderer puts it (src/rendering.ts). */
export function homeShot(home: IntroHome): FilmShot {
  const dx = Math.sin(home.yaw) * Math.cos(home.pitch), dy = Math.sin(home.pitch), dz = -Math.cos(home.yaw) * Math.cos(home.pitch);
  const at = home.firstPerson ? home.eye : {
    x: home.eye.x - dx * 4 + Math.cos(home.yaw) * 0.65,
    y: home.eye.y + 0.85 - dy * 4,
    z: home.eye.z - dz * 4 + Math.sin(home.yaw) * 0.65,
  };
  return { ...at, tx: at.x + dx * 20, ty: at.y + dy * 20, tz: at.z + dz * 20, fov: introRules.eyeFov };
}

// Catmull-Rom through points, at u in [0, points - 1].
function spline(points: readonly V3[], u: number): V3 {
  const i = clamp(Math.floor(u), 0, points.length - 2), t = clamp(u - i, 0, 1);
  const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
  const c = (a: number, b: number, d: number, e: number) =>
    0.5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (-a + 3 * b - 3 * d + e) * t * t * t);
  return { x: c(p0.x, p1.x, p2.x, p3.x), y: c(p0.y, p1.y, p2.y, p3.y), z: c(p0.z, p1.z, p2.z, p3.z) };
}

// Keep a shot out of the ground and walls, and in sight of what it frames.
export function clearShot(scene: IntroScene, c: FilmShot, anchor: V3, walls = true, ridges = true): FilmShot {
  const reach = { x: scene.extent.x + 40, z: scene.extent.z + 40 };
  c.x = clamp(c.x, -reach.x, reach.x);
  c.z = clamp(c.z, -reach.z, reach.z);
  const span = Math.hypot(c.x - anchor.x, c.y - anchor.y, c.z - anchor.z);
  if (walls && span > 0.05) {
    const blocked = scene.ray(anchor, c);
    if (blocked < 1) {
      const t = Math.max(0, blocked - 0.45 / span);
      c.x = anchor.x + (c.x - anchor.x) * t;
      c.y = anchor.y + (c.y - anchor.y) * t;
      c.z = anchor.z + (c.z - anchor.z) * t;
    }
  }
  if (scene.enclosed) return c;
  const g = scene.ground(c.x, c.z);
  if (!Number.isFinite(g)) return c;
  c.y = Math.max(c.y, g + 1.4);
  if (!ridges) return c;
  let lift = 0;
  for (let i = 1; i < 8; i++) {
    const s = i / 8, x = c.x + (c.tx - c.x) * s, z = c.z + (c.tz - c.z) * s;
    const y = c.y + lift * (1 - s) + (c.ty - c.y - lift) * s, h = scene.ground(x, z);
    if (Number.isFinite(h) && h + 0.8 > y) lift += (h + 0.8 - y) / (1 - s);
  }
  c.y += Math.min(lift, 25);
  return c;
}

export class MatchIntro {
  /** Seconds the player skipped ahead. */
  private skipped = 0;
  // The flight's camera and look points, built on the first frame.
  private path?: { eyes: V3[]; looks: V3[]; ends: number[] };

  constructor(readonly plan: IntroPlan, private scene: IntroScene, readonly motion = true) {}

  /** Seconds into the intro: the match clock, plus any skip. */
  time(matchSeconds: number) { return matchSeconds + this.skipped; }
  done(t: number) { return t >= this.plan.length; }

  /** Jumps to the drop. Returns the seconds still to run, or 0 if there was nothing to skip. */
  skip(matchSeconds: number) {
    const t = this.time(matchSeconds);
    if (t >= this.plan.dropAt) return 0;
    this.skipped += this.plan.dropAt - t;
    return this.plan.length - this.plan.dropAt;
  }

  private build(home: IntroHome) {
    const base = (x: number, z: number) => {
      const g = this.scene.ground(x, z);
      return Number.isFinite(g) ? g : home.eye.y - 1.6;
    };
    const stops = this.plan.stops;
    const last = { x: home.eye.x, z: home.eye.z };
    const first = stops[0] ?? last;
    // Travel runs from the enemy's end to the player; the camera keeps to
    // one side of that line, the side nearer the middle of the field.
    let tx = last.x - first.x, tz = last.z - first.z;
    const n = Math.hypot(tx, tz) || 1;
    tx /= n; tz /= n;
    let sx = -tz, sz = tx;
    const mid = stops.reduce((m, s) => ({ x: m.x + s.x / stops.length, z: m.z + s.z / stops.length }), { x: 0, z: 0 });
    if (stops.length && sx * -mid.x + sz * -mid.z < 0) { sx = -sx; sz = -sz; }
    const points: { x: number; y?: number; z: number }[] = [...stops, last];
    const looks = points.map((p) => ({ x: p.x, y: (p.y ?? base(p.x, p.z)) + 1.5, z: p.z }));
    // The last look is the soldier himself.
    looks[looks.length - 1] = { x: home.eye.x, y: home.eye.y - 0.4, z: home.eye.z };
    const eyes = looks.map((l) => ({ x: l.x + sx * introRules.side - tx * introRules.lead, y: l.y + introRules.height, z: l.z + sz * introRules.side - tz * introRules.lead }));
    // Under the title card the camera drifts in on the furthest objective
    // from further back and higher.
    eyes.unshift({ x: eyes[0].x - tx * 16, y: eyes[0].y + 7, z: eyes[0].z - tz * 16 });
    looks.unshift({ ...looks[0] });
    // Lift each point of the flight clear of the ground and of any ridge
    // between it and what it frames, once, here: lifting frame by frame jumps.
    for (let k = 0; k < eyes.length; k++) {
      const lifted = clearShot(this.scene, { ...eyes[k], tx: looks[k].x, ty: looks[k].y, tz: looks[k].z, fov: introRules.fov }, looks[k], false, true);
      eyes[k] = { x: lifted.x, y: lifted.y, z: lifted.z };
    }
    // Each leg of the flight takes time by its length, so a long crossing of
    // no man's land doesn't race and a short hop doesn't crawl.
    const legs = eyes.slice(2).map((e, i) => Math.hypot(e.x - eyes[i + 1].x, e.z - eyes[i + 1].z));
    const mean = legs.reduce((a, b) => a + b, 0) / Math.max(1, legs.length) || 1;
    const ends: number[] = [];
    let sum = 0;
    for (const leg of legs) ends.push(sum += 0.35 + 0.65 * leg / mean);
    this.path = { eyes, looks, ends: ends.map((e) => e / sum) };
  }

  // Along the flight: 0 to 1 drifting in under the title card, then 1 at the
  // furthest objective to (stops + 1) at the soldier, steady with a breath
  // at each objective.
  private along(t: number) {
    const title = Math.min(introRules.title, this.plan.dropAt / 3);
    if (t < title) { const s = clamp(t / title, 0, 1); return s * (2 - s) * 0.8 + s * 0.2; }
    const ends = this.path!.ends, s = clamp((t - title) / (this.plan.dropAt - title), 0, 1);
    let i = 0;
    while (i < ends.length - 1 && s > ends[i]) i++;
    const from = i ? ends[i - 1] : 0, f = clamp((s - from) / (ends[i] - from || 1), 0, 1);
    return 1 + i + f * 0.35 + smooth(f) * 0.65;
  }

  private flight(t: number, home: IntroHome): FilmShot {
    if (this.scene.enclosed || !this.plan.stops.length) {
      // Down the passage towards the soldier, from behind him.
      const h = homeShot({ ...home, firstPerson: true });
      const dx = Math.sin(home.yaw), dz = -Math.cos(home.yaw), back = lerp(6, 2.2, smooth(t / this.plan.dropAt));
      return clearShot(this.scene, { x: h.x - dx * back - dz * 0.5, y: h.y + 0.5, z: h.z - dz * back + dx * 0.5, tx: h.tx, ty: h.ty, tz: h.tz, fov: introRules.fov }, home.eye);
    }
    if (!this.path) this.build(home);
    const u = this.along(t), eye = spline(this.path!.eyes, u), look = spline(this.path!.looks, u);
    // High over the field: only the ground can get in the way, and a tree
    // trunk crossing the view is better than a jump to the near side of it.
    const c = clearShot(this.scene, { ...eye, tx: look.x, ty: look.y, tz: look.z, fov: introRules.fov }, look, false, false);
    const g = this.scene.ground(c.x, c.z);
    if (Number.isFinite(g)) c.y = Math.max(c.y, g + 5);
    return c;
  }

  /** The camera at t seconds, or null once the player's own view takes over. */
  shot(t: number, home: IntroHome): FilmShot | null {
    if (this.done(t) || !this.motion) return null;
    if (t < this.plan.dropAt) return this.flight(t, home);
    const from = this.flight(this.plan.dropAt, home), to = homeShot(home);
    const s = (t - this.plan.dropAt) / (this.plan.length - this.plan.dropAt), k = smooth(s);
    // Over the soldier first, then down into him: the height comes off late,
    // so the camera drops in from above rather than skimming through cover.
    const ky = smooth((s - 0.2) / 0.8);
    const c: FilmShot = {
      x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, ky), z: lerp(from.z, to.z, k),
      tx: lerp(from.tx, to.tx, k), ty: lerp(from.ty, to.ty, k), tz: lerp(from.tz, to.tz, k),
      fov: lerp(from.fov, to.fov, k),
    };
    // Out of the ground only: pulling in at walls or lifting over parapets
    // here would jump the camera as cover passes under it.
    return this.scene.enclosed ? clearShot(this.scene, c, to) : clearShot(this.scene, c, to, false, false);
  }

  /** The objective being named at t, and how far it has faded in (0 to 1). */
  naming(t: number): { stop: IntroStop; index: number; alpha: number } | null {
    if (!this.motion || !this.path || t < introRules.title || t >= this.plan.dropAt) return null;
    const u = this.along(t), index = Math.round(u) - 1;
    const stop = this.plan.stops[index];
    if (!stop) return null;
    return { stop, index, alpha: clamp(1 - Math.abs(u - 1 - index) / 0.42, 0, 1) };
  }

  /** The point in the world a named objective's label sits on. */
  stopPoint(index: number): V3 | null {
    const l = this.path?.looks[index + 1];
    return l ? { x: l.x, y: l.y + 2.5, z: l.z } : null;
  }

  /** Whole seconds left on the count, during the drop; 0 otherwise. */
  count(t: number) {
    return t >= this.plan.dropAt && t < this.plan.length ? Math.ceil(this.plan.length - t) : 0;
  }
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The title card's markup: place and date, the armies, the mode, the soldier. */
export function introTitleHTML(plan: IntroPlan, soldier?: { title: string; unit: string }) {
  const t = plan.title;
  return `<div class="intro-place">${escape(t.place.toUpperCase())}</div>${t.date ? `<div class="intro-date">${escape(t.date.toUpperCase())}</div>` : ""}`
    + `<div class="intro-armies"><span class="ours">${escape(t.ours)}</span><i>against</i><span class="theirs">${escape(t.theirs)}</span></div>`
    + `<div class="intro-mode">${escape(t.mode)}</div>`
    + (soldier ? `<div class="intro-soldier"><b>${escape(soldier.title)}</b><span>${escape(soldier.unit)}</span></div>` : "");
}
export const introText = escape;
