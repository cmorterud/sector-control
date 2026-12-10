// The hive section leader: how a squad carries out its mission.
//
// First drill, fix and flank (SS 143, 1917: the rifle sections and Lewis gun
// fix the enemy with fire while the bombers and the rest work round a
// flank). A squad sent against a flag the side believes is defended picks a
// flank from the shared picture, the side of the flag with less enemy
// believed on it, and keeps it for the length of the mission. Two of every
// five of its soldiers take their posts round that side; the others hold
// the base of fire and go in for the flag as before.
//
// The legacy brain also sends a flanker, one soldier in five, to whichever
// side post scores best for him alone: each picks for himself, so they
// split to both sides.
import type { Vec } from "./map";
import { believedStrength, type Mission } from "./hive-command";
import type { Game, Soldier } from "./simulation";
import type { Squad } from "./squads";

export const sectionRules = {
  // A flag with fewer enemies believed near than this is simply walked onto.
  flankAt: 2,
  // The flank is judged, and taken, this far to the side of the flag.
  offset: 22,
  // Enemy strength is counted within this of each side's point.
  reach: 20,
  // Of each five soldiers in a squad, the ones in these places go round.
  places: [1, 3],
  every: 5,
};

export interface Drill {
  kind: "fixAndFlank";
  flag: number;
  // The point to the side of the flag the flankers work round.
  side: Vec;
  since: number;
}
const drills = new WeakMap<Squad, Drill>();
export const squadDrill = (s: Squad) => drills.get(s);

// Called when the side plans: gives each attacking squad its drill.
export function leadSection(g: Game, s: Squad, mission: Mission | undefined, centre: Vec) {
  const side = g.picture?.sides[s.team];
  const flag = mission ? g.sectors[mission.flag] : undefined;
  const attacking = !!mission && !!flag && (mission.kind === "assault" || mission.kind === "fix") && flag.owner !== s.team;
  if (!side || !attacking || believedStrength(side, g.tick, flag!) < sectionRules.flankAt) { drills.delete(s); return; }
  const old = drills.get(s);
  // Kept for the mission: a flank changed every plan is no flank.
  if (old && old.flag === mission!.flag && old.since >= mission!.since) return;
  const dx = flag!.x - centre.x, dz = flag!.z - centre.z, d = Math.hypot(dx, dz);
  if (d < 1) { drills.delete(s); return; }
  // Left and right of the squad's line of approach.
  const point = (sign: number): Vec => ({ x: flag!.x - (dz / d) * sign * sectionRules.offset, z: flag!.z + (dx / d) * sign * sectionRules.offset });
  const left = point(1), right = point(-1);
  const foeLeft = believedStrength(side, g.tick, left, sectionRules.reach), foeRight = believedStrength(side, g.tick, right, sectionRules.reach);
  // The emptier side; on a tie, odd and even squads take different sides.
  const pick = foeLeft < foeRight || (foeLeft === foeRight && s.id % 2 === 0) ? left : right;
  drills.set(s, { kind: "fixAndFlank", flag: mission!.flag, side: pick, since: g.tick });
}

// The point a soldier works round, when its squad is flanking and it is one
// of the flankers; otherwise null.
export function flankPoint(g: Game, p: Soldier, s: Squad | undefined): Vec | null {
  if (!s) return null;
  const drill = drills.get(s);
  if (!drill || drill.flag !== p.objective) return null;
  const place = s.members.indexOf(p.id);
  return place >= 0 && sectionRules.places.includes(place % sectionRules.every) ? drill.side : null;
}
