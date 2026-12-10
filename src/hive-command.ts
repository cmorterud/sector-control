// The hive commander: one plan a side, made from the shared picture.
//
// The legacy commander (src/squads.ts commandTeam) sends each squad to the
// flag that is cheapest for that squad, one squad at a time. This one plans
// for the side as a whole, from what the side believes (src/hive-picture.ts):
//
//  1. Hold what is threatened, with as much as the threat calls for.
//  2. Pick one main effort: the flag where the side can bring the most
//     strength against the least believed resistance, and send enough squads
//     there together to outnumber it. It stays the main effort until it
//     falls or has plainly failed.
//  3. Spend what is left thinly: a squad to pin each other enemy flag, so its
//     garrison cannot walk to the main effort.
//  4. With four squads or more, keep one back in reserve at the flag nearest
//     the main effort.
//
// The plan is written on the side's intent board, where every later layer
// reads its mission. For now a mission reaches the soldiers through the
// levers squads already have: the squad's flag, the reserve, and the massed
// assault that waits short of the flag until enough have gathered.
import { dist, type Vec } from "./map";
import { objectiveOpen } from "./offensive";
import { beliefWeight, type SidePicture } from "./hive-picture";
import type { Game, Soldier, Team } from "./simulation";
import type { Squad } from "./squads";

export const commandRules = {
  // Strength within this of a flag bears on it.
  near: 30,
  // The main effort is sent this many soldiers for each enemy believed on the
  // flag, and never fewer than minMass or less than massShare of the
  // soldiers free to attack.
  odds: 1.5,
  minMass: 8,
  massShare: 0.5,
  // A threatened flag of its own gets this many for each enemy believed near.
  holdOdds: 1.2,
  // The defenders of an offensive garrison every flag under attack, this
  // share of their strength spread evenly over them, whatever is believed.
  garrisonShare: 0.9,
  // Of that, this share is spread evenly and the rest follows the enemy
  // believed within `bearing` metres of each flag.
  evenShare: 0.35,
  bearing: 45,
  // A held flag with less than this share of what it needs takes a squad
  // from a flag with more than it needs.
  shortShare: 0.6,
  // A flag keeps its holders until it has this many soldiers more than it needs.
  spare: 4,
  // The main effort changes only for a flag this much better, and not at all
  // for the first while unless it has fallen.
  commitTicks: 20 * 30,
  switchMargin: 6,
  // A squad already on a mission is this many metres "nearer" to it than it
  // stands, so squads are not swapped between flags every plan.
  keep: 20,
  // Metres of approach that weigh as one enemy when choosing the main effort.
  metresPerEnemy: 12,
};

export type MissionKind = "assault" | "fix" | "hold" | "reserve";
export interface Mission {
  squad: number;
  kind: MissionKind;
  flag: number;
  since: number;
}
export interface IntentBoard {
  // The main effort's flag, or -1 when the side only holds.
  main: number;
  mainSince: number;
  missions: Record<number, Mission>;
  plannedAt: number;
}
export const createBoard = (): IntentBoard => ({ main: -1, mainSince: 0, missions: {}, plannedAt: -1 });

const soldier = (g: Game, id: number) => (g.players[id]?.id === id ? g.players[id] : g.players.find((p) => p.id === id));
const living = (g: Game, s: Squad) => s.members.map((id) => soldier(g, id)).filter((q): q is Soldier => !!q && q.hp > 0 && !q.downed);
function centre(g: Game, s: Squad, alive: Soldier[]): Vec {
  if (!alive.length) return g.map.spawn[s.team];
  return { x: alive.reduce((n, q) => n + q.x, 0) / alive.length, z: alive.reduce((n, q) => n + q.z, 0) / alive.length };
}
// Enemies the side believes are near a spot, each counted by how much its
// report still holds.
export function believedStrength(side: SidePicture, tick: number, at: Vec, radius = commandRules.near) {
  let n = 0;
  for (const b of side.beliefs.values()) if (dist(b, at) < radius) n += beliefWeight(b, tick);
  return n;
}

// Plans for one side and sets its squads' flags. Returns false when the side
// has no picture or nothing to command, so the caller can fall back.
export function commandHive(g: Game, team: Team, squads: Squad[]): boolean {
  const side = g.picture?.sides[team];
  if (!side || !squads.length) return false;
  const board = (side.board ??= createBoard());
  const flags = g.sectors.map((s, i) => ({ s, i })).filter((f) => objectiveOpen(g, f.i)).map((f) => {
    const foe = believedStrength(side, g.tick, f.s);
    const owned = f.s.owner === team;
    return { ...f, foe, owned, threatened: owned && (f.s.contested || Math.abs(f.s.control) < 0.97 || foe >= 1) };
  });
  if (!flags.length) return false;
  const units = squads.map((s) => { const alive = living(g, s); return { s, alive, n: alive.length, at: centre(g, s, alive), taken: false }; });
  for (const u of units) { u.s.reserve = false; }
  const missions: Record<number, Mission> = {};
  const give = (u: (typeof units)[number], kind: MissionKind, flag: number) => {
    const old = board.missions[u.s.id];
    missions[u.s.id] = { squad: u.s.id, kind, flag, since: old && old.kind === kind && old.flag === flag ? old.since : g.tick };
    u.taken = true;
    u.s.objective = flag;
    u.s.reserve = kind === "reserve";
  };
  // Nearest free squads first; one already bound for this flag counts as nearer.
  const nearest = (to: Vec, flag: number) => units.filter((u) => !u.taken && u.n > 0)
    .sort((a, b) => dist(a.at, to) - (a.s.objective === flag ? commandRules.keep : 0) - (dist(b.at, to) - (b.s.objective === flag ? commandRules.keep : 0)) || a.s.id - b.s.id);
  const send = (flag: (typeof flags)[number], kind: MissionKind, soldiers: number, atLeast = 1) => {
    let sent = 0, count = 0;
    for (const u of nearest(flag.s, flag.i)) {
      if (count >= atLeast && sent >= soldiers) break;
      give(u, kind, flag.i);
      sent += u.n;
      count++;
    }
    return sent;
  };

  // A squad with nobody left standing keeps its mission until it is back:
  // dropped and handed a new one on its return, it changed flags with every
  // wave of reinforcements.
  for (const u of units) {
    const old = board.missions[u.s.id];
    if (u.n || !old || old.kind === "hold" || !flags.some((f) => f.i === old.flag)) continue;
    missions[u.s.id] = old;
    u.taken = true;
    u.s.reserve = old.kind === "reserve";
  }
  // 1. Hold what is threatened, the worst threatened first. The defenders of
  // an offensive hold every flag it is after. A squad already holding a flag
  // stays on it while it is needed there: without that, squads were sent
  // from flag to flag as the threats changed order, and spent the battle
  // walking between them (Village's defenders won 2 of 12 against the legacy
  // commander's 6; 2026-12-10).
  const defending = !!g.offensive && g.offensive.attacker !== team;
  const strength = units.reduce((n, u) => n + u.n, 0);
  const garrisoned = flags.filter((f) => f.owned && (defending || f.threatened));
  // Defenders match the attack: part of the garrison spread evenly, the
  // rest in proportion to the enemy believed to bear on each flag, counted
  // out to where an attack forms up.
  const bearing = garrisoned.map((f) => (defending ? believedStrength(side, g.tick, f.s, commandRules.bearing) : 0));
  const allBearing = bearing.reduce((a, b) => a + b, 0);
  const garrison = (k: number) => !defending ? 0
    : Math.ceil(strength * commandRules.garrisonShare * (allBearing > 0 ? commandRules.evenShare / garrisoned.length + (1 - commandRules.evenShare) * bearing[k] / allBearing : 1 / garrisoned.length));
  const holds = garrisoned.map((f, k) => ({ f, need: Math.max(garrison(k), Math.ceil(f.foe * commandRules.holdOdds)), got: 0, squads: 0 }))
    .sort((a, b) => b.f.foe - a.f.foe || a.f.i - b.f.i);
  // Squads already holding a garrisoned flag stay while it is short of what
  // it needs, and one more besides: strength rises and falls with every
  // death and reinforcement, and a squad sent away each time its flag had
  // one too many never stopped walking.
  for (const h of holds)
    for (const u of units) {
      const old = board.missions[u.s.id];
      if (u.taken || old?.kind !== "hold" || old.flag !== h.f.i || h.got >= h.need + commandRules.spare) continue;
      give(u, "hold", h.f.i);
      // A squad wiped out comes back to its flag with the next reinforcements:
      // it counts for half, so the flag is not refilled from another's
      // garrison and then held twice over.
      h.got += u.n || Math.ceil(u.s.members.length / 2);
      h.squads++;
    }
  const short = (h: (typeof holds)[number]) => h.squads < 1 || h.got < h.need;
  // Free squads fill what is short, the nearest first.
  for (const h of holds)
    for (const u of nearest(h.f.s, h.f.i)) {
      if (!short(h)) break;
      give(u, "hold", h.f.i);
      h.got += u.n;
      h.squads++;
    }
  // A flag left badly short takes a squad from one that can spare it.
  for (const h of holds) {
    while (h.squads < 1 || h.got < h.need * commandRules.shortShare) {
      const spare = holds.filter((d) => d !== h).flatMap((d) => units.filter((u) => missions[u.s.id]?.kind === "hold" && missions[u.s.id].flag === d.f.i && d.squads > 1 && d.got - u.n >= d.need).map((u) => ({ d, u })))
        .sort((a, b) => dist(a.u.at, h.f.s) - dist(b.u.at, h.f.s) || a.u.s.id - b.u.s.id)[0];
      if (!spare) break;
      spare.d.got -= spare.u.n;
      spare.d.squads--;
      give(spare.u, "hold", h.f.i);
      h.got += spare.u.n;
      h.squads++;
    }
  }

  // 2. The main effort.
  const targets = flags.filter((f) => !f.owned);
  const free = () => units.filter((u) => !u.taken && u.n > 0);
  const freeStrength = free().reduce((n, u) => n + u.n, 0);
  const middle = free().reduce((a, u) => ({ x: a.x + u.at.x * u.n / Math.max(1, freeStrength), z: a.z + u.at.z * u.n / Math.max(1, freeStrength) }), { x: 0, z: 0 });
  // Lower is better: believed defenders, plus the approach in enemies' worth;
  // a flag nobody holds is easier than one that must be knocked down first.
  const cost = (f: (typeof flags)[number]) => f.foe * commandRules.odds + dist(middle, f.s) / commandRules.metresPerEnemy + (f.s.owner ? 2 : 0);
  let main = targets.find((f) => f.i === board.main);
  if (targets.length && freeStrength > 0) {
    const best = targets.reduce((a, b) => (cost(b) < cost(a) || (cost(b) === cost(a) && b.i < a.i) ? b : a));
    const committed = !!main && g.tick - board.mainSince < commandRules.commitTicks;
    if (!main || (!committed && cost(best) + commandRules.switchMargin < cost(main))) main = best;
  } else main = undefined;
  if (main && main.i !== board.main) board.mainSince = g.tick;
  board.main = main?.i ?? -1;
  const others = targets.filter((f) => f !== main).sort((a, b) => dist(middle, a.s) - dist(middle, b.s) || a.i - b.i);
  // 4 (decided before the rest is spent). A reserve, when there are squads to spare.
  let reserve: (typeof units)[number] | undefined;
  const ownedFlags = flags.filter((f) => f.owned);
  if (main && units.length >= 4 && ownedFlags.length && free().length >= 3) {
    const post = ownedFlags.reduce((a, b) => (dist(b.s, main!.s) < dist(a.s, main!.s) ? b : a));
    // The squad nearest that flag and farthest from the fight.
    reserve = free().sort((a, b) => dist(a.at, post.s) - dist(b.at, post.s) || a.s.id - b.s.id)[0];
    give(reserve, "reserve", post.i);
  }
  if (main) {
    const mass = Math.max(commandRules.minMass, Math.ceil(main.foe * commandRules.odds), Math.ceil((freeStrength - (reserve?.n ?? 0)) * commandRules.massShare));
    // 3. One squad to pin each other target, while the main effort keeps its mass.
    const pinning = Math.max(0, Math.min(others.length, free().length - Math.max(1, Math.ceil(mass / 5))));
    send(main, "assault", mass);
    for (const f of others.slice(0, Math.min(pinning, free().length))) send(f, "fix", 0);
    // Whatever is still free joins the main effort.
    for (const u of free()) give(u, "assault", main.i);
  } else {
    // Nothing to attack: stand on its own flags nearest the enemy.
    const posts = [...ownedFlags].sort((a, b) => b.foe - a.foe || a.i - b.i);
    free().forEach((u, k) => { if (posts.length) give(u, "hold", posts[k % posts.length].i); });
  }
  // The massed assault waits short of an enemy-held flag until enough have
  // gathered (src/squads.ts formUp).
  for (const u of units) {
    const m = missions[u.s.id];
    const massed = m?.kind === "assault" && !!g.sectors[m.flag].owner && g.sectors[m.flag].owner !== team;
    if (massed) u.s.assault ??= g.tick;
    else u.s.assault = null;
  }
  board.missions = missions;
  board.plannedAt = g.tick;
  return true;
}
