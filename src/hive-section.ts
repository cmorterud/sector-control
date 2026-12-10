// The hive section leader: one route a squad.
//
// Under the legacy brain every soldier sent to a flag searches its own way
// there, weighed against the side's danger map. Sixty soldiers make sixty
// long searches of 4,500 to 7,000 nodes each, and they arrive one by one by
// sixty slightly different ways. Here the squad's leader finds one route to
// the squad's flag, a slice of the search a tick (src/navigation-search.ts),
// and the squad marches along it together: each soldier only finds its way
// to a point a little way ahead on that route, a short search. Near the
// flag the march ends and each soldier picks its post as before.
import { blocked, dist, walkSegment, type Vec } from "./map";
import { dueOn } from "./bot-scheduler";
import { searchWork } from "./navigation-search";
import { pathfindSliced, type Game, type Soldier, type Team } from "./simulation";
import { dangerCost, type Squad } from "./squads";

export const sectionRules = {
  // The leader looks at its route this often.
  everyTicks: 30,
  // Nodes of a squad's route search a tick (some 6 ms).
  slice: 600,
  // Route points are this far apart, and a soldier makes for the one this
  // many ahead of where it is.
  spacing: 12,
  ahead: 2,
  // Within this of the flag the march is over.
  marchBeyond: 40,
  // A soldier this far off the route finds its own way; a squad whose
  // leader is this far off it gets a new one, no more often than replanTicks.
  strayed: 30,
  replanTicks: 150,
  // A route nobody could find is asked for again after this long.
  retryTicks: 300,
  // Soldiers spread this far to either side of the route, in files.
  files: 5,
  fileGap: 1.8,
};

export interface SquadRoute {
  flag: number;
  from: Vec;
  points: Vec[];
  pending: boolean;
  at: number;
}
const routes = new WeakMap<Squad, SquadRoute>();
export const squadRoute = (s: Squad) => routes.get(s);

const soldier = (g: Game, id: number) => (g.players[id]?.id === id ? g.players[id] : g.players.find((p) => p.id === id));
const living = (g: Game, s: Squad) => s.members.map((id) => soldier(g, id)).filter((q): q is Soldier => !!q && q.hp > 0 && !q.downed);
// The living member nearest the middle of the squad: the route starts where
// most of the squad is, and on ground a soldier stands on.
function leaderOf(alive: Soldier[]) {
  const x = alive.reduce((n, q) => n + q.x, 0) / alive.length, z = alive.reduce((n, q) => n + q.z, 0) / alive.length;
  return alive.reduce((a, b) => (dist(b, { x, z }) < dist(a, { x, z }) || (dist(b, { x, z }) === dist(a, { x, z }) && b.id < a.id) ? b : a));
}
// Points every `spacing` metres along a route, ending on its last point.
export function resample(route: Vec[], spacing: number) {
  if (route.length < 2) return route.map((v) => ({ ...v }));
  const out: Vec[] = [{ ...route[0] }];
  let left = spacing;
  for (let i = 1; i < route.length; i++) {
    let a = route[i - 1];
    const b = route[i];
    let d = dist(a, b);
    while (d >= left && d > 0) {
      const t = left / d;
      a = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, ...(b.y === undefined ? {} : { y: b.y }) };
      out.push(a);
      d = dist(a, b);
      left = spacing;
    }
    left -= d;
  }
  const end = route[route.length - 1];
  if (dist(out[out.length - 1], end) > 0.5) out.push({ ...end });
  return out;
}
const nearestIndex = (points: Vec[], at: Vec) => points.reduce((best, v, i) => (dist(v, at) < dist(points[best], at) ? i : best), 0);

// Each tick, for a hive side: start, carry on or renew its squads' routes.
export function leadSections(g: Game, team: Team, squads: Squad[]) {
  for (const s of squads) {
    let r = routes.get(s);
    if (!r?.pending && !dueOn(g.tick, s.id, sectionRules.everyTicks)) continue;
    if (s.objective < 0 || !g.sectors[s.objective]) continue;
    const alive = living(g, s);
    if (!alive.length) continue;
    const flag = g.sectors[s.objective];
    if (!r?.pending) {
      const leader = leaderOf(alive);
      const far = dist(leader, flag) > sectionRules.marchBeyond;
      const fresh = !r || r.flag !== s.objective;
      const failed = !!r && !r.points.length;
      const off = !!r && r.points.length > 0 && dist(leader, r.points[nearestIndex(r.points, leader)]) > sectionRules.strayed;
      const again = fresh || (failed ? g.tick - r!.at >= sectionRules.retryTicks : off && g.tick - r!.at >= sectionRules.replanTicks);
      if (!far || !again) continue;
      r = { flag: s.objective, from: { x: leader.x, z: leader.z, y: leader.y }, points: [], pending: true, at: g.tick };
      routes.set(s, r);
    }
    const before = searchWork.expanded;
    const found = pathfindSliced(g, s, r.from, flag, sectionRules.slice, dangerCost(g, team));
    g.scheduler.charge(g.tick, "squadRoute", searchWork.expanded - before);
    if (found === null) continue;
    r.pending = false;
    r.at = g.tick;
    r.points = found.length ? resample([r.from, ...found], sectionRules.spacing) : [];
  }
}

// Where a soldier marching with its squad should make for now, or null when
// it should find its own way: no route yet, near the flag, or strayed.
export function marchPoint(g: Game, p: Soldier, s: Squad | undefined): Vec | null {
  if (!s || g.settingsOf(p.team).brain !== "hive") return null;
  const r = routes.get(s);
  if (!r || r.pending || r.flag !== p.objective || r.points.length < 3) return null;
  const flag = g.sectors[r.flag];
  if (dist(p, flag) <= sectionRules.marchBeyond) return null;
  const i = nearestIndex(r.points, p);
  if (dist(p, r.points[i]) > sectionRules.strayed) return null;
  const k = Math.min(i + sectionRules.ahead, r.points.length - 1);
  const to = r.points[k];
  // The march hands over to post picking short of the flag.
  if (dist(to, flag) <= sectionRules.marchBeyond * 0.5) return null;
  // Files to either side of the route, so a squad is not one long queue.
  const back = r.points[k - 1], along = dist(back, to);
  const file = (p.teamIndex % sectionRules.files) - (sectionRules.files - 1) / 2;
  if (along > 0.1 && file !== 0) {
    const side = { x: to.x - ((to.z - back.z) / along) * file * sectionRules.fileGap, z: to.z + ((to.x - back.x) / along) * file * sectionRules.fileGap };
    if (!blocked(side.x, side.z, 0.6, g.map) && walkSegment(to, side, g.map)) return side;
  }
  return to;
}
