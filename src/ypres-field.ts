import { groundHeight, type Box, type Depression, type MapDefinition, type Vec, type WireSegment } from "./map";
import type { TankModel } from "./tanks";
import { craterPonds } from "./no-mans-land";

// Ypres's no man's land, filled (Cody, 2026-12-07: "a signature map"). The
// Frezenberg ground in August 1917 after a month of rain and shelling: shell
// holes overlapping shell holes, half of them full of water, the drowned
// Hanebeek wandering down the middle, the stumps of a roadside avenue and of
// the hedges, old wire left from earlier attacks and two tanks that bogged
// on the 16th of August and were never recovered.
//
// It is also the cover a 90 m crossing needs: crater bowls hide a crouching
// soldier, stumps and the hulls stop rounds, and nothing stands tall enough
// to make a fortress. Everything here is fixed by the layout (no simulation
// randomness), so every match, and both ends of a co-op game, see the same field.

const hash = (n: number) => {
  const s = Math.sin(n * 91.3458 + 17.17) * 47453.5453;
  return s - Math.floor(s);
};

export const ypresFieldRules = {
  // Where the field is dressed: inside each side's wire, and short of the
  // sector's long edges.
  halfWidth: 33,
  halfDepth: 72,
  craters: 44,
  scars: 80,
  stumps: 30,
  tangles: 9,
};

// A crater that lands where it lands: kept off what the layout already put in
// no man's land (the landmarks, the low remnants) and off the wire belts.
interface Keep extends Vec { r: number }

export interface Derelict extends Vec {
  model: TankModel;
  yaw: number;
  pitch: number;
  roll: number;
  // How far the hull sits down into the mud, metres.
  sink: number;
}

export interface YpresField {
  craters: (Vec & { radius: number; depth: number })[];
  scars: Depression[];
  derelicts: Derelict[];
}

// The two bogged Mark IVs, nose down in their own shell holes, facing the
// German line they were driving at. Their hulls run along x so the collider
// (an axis-aligned box) matches what is drawn.
export const ypresDerelicts: Derelict[] = [
  { model: "mark-iv", x: -7, z: 19, yaw: Math.PI / 2 + 0.06, pitch: 0.11, roll: 0.07, sink: 0.55 },
  { model: "mark-iv", x: 21, z: -50, yaw: Math.PI / 2 - 0.05, pitch: -0.05, roll: -0.09, sink: 0.45 },
];

// The terrain half: craters, scars and the drowned stream, cut into the
// ground with the rest of the relief. `keep` lists places to leave whole.
export function ypresFieldTerrain(keep: Keep[]): YpresField {
  const r = ypresFieldRules;
  const craters: YpresField["craters"] = [];
  // Each derelict sits in the crater it bogged in.
  for (const d of ypresDerelicts) craters.push({ x: d.x + 1.5, z: d.z, radius: 5.2, depth: 1 });
  const clear = (x: number, z: number, radius: number) =>
    !keep.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + radius) &&
    // Overlapping is the look; one crater swallowing another is not.
    !craters.some((c) => Math.hypot(x - c.x, z - c.z) < (c.radius + radius) * 0.62);
  for (let i = 0; craters.length < r.craters + ypresDerelicts.length && i < 2000; i++) {
    // Thicker toward the middle, where the barrages fell on both sides' lines
    // and on the attacks between them.
    const u = hash(i * 3.1) * 2 - 1, x = Math.sign(u) * Math.abs(u) ** 1.35 * r.halfWidth * 0.94;
    const z = (hash(i * 7.7) * 2 - 1) * r.halfDepth;
    const radius = 2.3 + hash(i * 1.9) ** 1.6 * 2.6;
    if (!clear(x, z, radius)) continue;
    // Deep enough that a man crouching in the bottom is out of sight of
    // both lines (relief cuts up to 1.3 m here, src/trench-map.ts).
    craters.push({ x, z, radius, depth: 0.75 + hash(i * 5.3) * 0.45 });
  }
  const scars: Depression[] = [];
  for (let i = 0; scars.length < r.scars && i < 3000; i++) {
    const x = (hash(i * 4.3 + 11) * 2 - 1) * r.halfWidth, z = (hash(i * 6.1 + 5) * 2 - 1) * r.halfDepth;
    const radius = 1 + hash(i * 2.7) * 1.6;
    if (keep.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + radius)) continue;
    if (craters.some((c) => Math.hypot(x - c.x, z - c.z) < c.radius * 0.7)) continue;
    const squash = 0.7 + hash(i * 8.9) * 0.5;
    scars.push({ x, z, radiusX: radius * squash, radiusZ: radius / squash, depth: 0.16 + hash(i * 3.3) * 0.22, rotation: hash(i * 9.1) * Math.PI, irregularity: 0.14, phase: i * 1.37 });
  }
  // The Hanebeek: a drowned ditch wandering north to south a little on the
  // German side of the middle, a chain of long hollows that hold water.
  for (let z = -r.halfDepth + 4, i = 0; z <= r.halfDepth - 4; z += 7.5, i++) {
    const x = 5 + Math.sin(z * 0.045 + 0.6) * 6 + Math.sin(z * 0.13) * 1.5;
    const ahead = 5 + Math.sin((z + 7.5) * 0.045 + 0.6) * 6 + Math.sin((z + 7.5) * 0.13) * 1.5;
    if (keep.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + 1)) continue;
    scars.push({ x, z, radiusX: 1.9 + hash(i * 2.2) * 0.6, radiusZ: 5.2, depth: 0.42, rotation: Math.atan2(ahead - x, 7.5), irregularity: 0.12, phase: 40 + i });
  }
  return { craters, scars, derelicts: ypresDerelicts };
}

// The standing half, laid on the cut ground: shattered trees and stumps, old
// tangles of wire, and the colliders for the derelict hulls.
export function ypresFieldStanding(map: MapDefinition): { boxes: Box[]; wire: WireSegment[] } {
  const r = ypresFieldRules, boxes: Box[] = [], wire: WireSegment[] = [];
  const ponds = craterPonds(map);
  const taken = (x: number, z: number, w: number, d: number) =>
    [...map.boxes, ...boxes].some((b) => Math.abs(b.x - x) < (b.w + w) / 2 + 0.8 && Math.abs(b.z - z) < (b.d + d) / 2 + 0.8) ||
    (map.wireBelts ?? []).some((b) => Math.abs(b.x - x) < (b.w + w) / 2 + 0.5 && Math.abs(b.z - z) < (b.d + d) / 2 + 0.5) ||
    map.sectors.some((s) => Math.hypot(s.x - x, s.z - z) < 8);
  const wet = (x: number, z: number, pad: number) => ponds.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius + pad);
  // The lowest ground under a footprint, so nothing floats on a crater lip.
  const footing = (x: number, z: number, w: number, d: number) => {
    let low = Infinity, high = -Infinity;
    for (const [dx, dz] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const y = groundHeight(x + (dx * w) / 2, z + (dz * d) / 2, map);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    return { low, high };
  };
  // Derelicts: one solid box per hull, its render hidden (src/rendering.ts
  // draws the tank itself), resting on the bottom of its shell hole.
  ypresDerelicts.forEach((d, i) => {
    const { low } = footing(d.x, d.z, 7.6, 3.8);
    boxes.push({ id: `derelict-${i}`, kind: "barrier", x: d.x, z: d.z, w: 7.6, d: 3.8, h: 2.45 - d.sink, baseY: low });
  });
  // The avenue of the old Frezenberg road crosses no man's land on a slant;
  // every few metres a trunk still stands, snapped off at a man's height or
  // two. Hedge stumps lie scattered across the rest.
  const avenue = (t: number) => ({ x: -28 + t * 56, z: -64 + t * 118 });
  let n = 0;
  for (let i = 0; n < r.stumps && i < 400; i++) {
    const onRoad = i % 3 !== 2;
    const p = onRoad ? avenue(hash(i * 2.9)) : { x: (hash(i * 5.5) * 2 - 1) * r.halfWidth, z: (hash(i * 3.9) * 2 - 1) * r.halfDepth };
    const x = p.x + (onRoad ? (i % 2 ? 2.2 : -2.2) + (hash(i * 7.3) - 0.5) : 0), z = p.z + (onRoad ? (hash(i * 1.1) - 0.5) * 2 : 0);
    const tall = hash(i * 4.4) < 0.55, w = tall ? 0.4 + hash(i) * 0.2 : 0.7 + hash(i) * 0.3;
    if (Math.abs(x) > r.halfWidth || Math.abs(z) > r.halfDepth || taken(x, z, w, w) || wet(x, z, 0.8)) continue;
    const { low, high } = footing(x, z, w, w);
    if (high - low > 0.5) continue;
    n++;
    boxes.push(tall
      ? { id: `field-tree-${i}`, kind: "tree", treeStyle: hash(i * 6.6) < 0.6 ? "snapped" : "bare", x, z, w, d: w, h: 1.6 + hash(i * 8.1) * 3.4 + (high - low), baseY: low - 0.05 }
      : { id: `field-stump-${i}`, kind: "stump", x, z, w, d: w, h: 0.45 + hash(i * 8.1) * 0.4 + (high - low), baseY: low - 0.03 });
  }
  // Wire from earlier attacks, long since cut by shellfire: low tangles that
  // catch the eye and the rain but no longer stop anyone.
  for (let i = 0, made = 0; made < r.tangles && i < 300; i++) {
    const x = (hash(i * 9.7 + 3) * 2 - 1) * (r.halfWidth - 4), z = (hash(i * 2.3 + 7) * 2 - 1) * r.halfDepth;
    if (taken(x, z, 3, 4) || wet(x, z, 0.5)) continue;
    made++;
    wire.push({ id: `old-wire-${i}`, team: x < 0 ? "blue" : "red", x, z, w: 3, d: 4, broken: true });
  }
  return { boxes, wire };
}
