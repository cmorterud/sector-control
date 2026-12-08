// How long a match stands to at the start while the match intro plays
// (src/match-intro.ts). Kept apart from the intro itself so the co-op server
// (worker/coop.ts) can hold its rounds for the same time without the intro's
// presentation code.
import type { MapDefinition } from "./map";

export const introRules = {
  // Seconds the title card holds before the first objective is named.
  title: 3.2,
  // Seconds for each objective the camera passes, inside these bounds.
  perStop: 2.8,
  flyMin: 7,
  flyMax: 14,
  // Into the soldier's eyes; the count runs over it.
  drop: 3,
  // Objectives named on the way, the soldier's own line included.
  maxStops: 5,
  // The flight: this far to the side of the line of objectives and above it,
  // looking at each one from a little behind it.
  side: 24,
  height: 15,
  lead: 9,
  fov: 58,
  // The soldier's own view, as the renderer draws it.
  eyeFov: 70,
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// How many objectives a map's flight names (its own line included).
function stopCount(map: MapDefinition) {
  if (map.fort) return 1;
  const objectives = map.scoring === "ctf" ? 2 : map.sectors.length;
  return Math.min(introRules.maxStops, objectives + 1);
}

/** Seconds of flight for a map: its objectives at a steady pace. */
export function flightSeconds(map: MapDefinition) {
  return clamp((stopCount(map) - 1) * introRules.perStop + introRules.title, introRules.flyMin, introRules.flyMax);
}

/**
 * Seconds a match on this map stands to for its intro: none where a zero
 * hour bombardment already holds the start, or on the Training Grounds.
 */
export function standToSeconds(map: MapDefinition) {
  if (map.id === "training" || map.offensive?.zeroHour) return 0;
  return flightSeconds(map) + introRules.drop;
}

