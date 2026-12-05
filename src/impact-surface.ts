// What a round or a blast struck, as far as its look is concerned: the dust,
// chips and sparks it throws. Presentation only; nothing here feeds the sim.
import { craterPonds } from "./no-mans-land";
import { groundHeight, type Box, type MapDefinition, type Vec } from "./map";
import type { DebrisKind } from "./environment-effects";

export type ImpactMaterial =
  | "earth" | "mud" | "chalk" | "sand" | "stone" | "brick" | "concrete"
  | "wood" | "leaf" | "sandbag" | "metal" | "water" | "cloth";

// The ground each battlefield is fought over. Spring Offensive is Picardy
// chalk, Gallipoli's ridges sandy clay, Ypres wet Flanders clay; the forts
// and the airship have no open ground of their own.
export function groundMaterial(map: Pick<MapDefinition, "id">): ImpactMaterial {
  switch (map.id) {
    case "spring-offensive": return "chalk";
    case "gallipoli": return "sand";
    case "trenches": case "night-raid": return "mud";
    case "fort-vaux": return "stone";
    case "zeppelin": return "metal";
    default: return "earth";
  }
}

// Flemish and Picardy farms were brick; Verdun's and the coast's stone.
const brickCountry = new Set(["spring-offensive", "trenches", "night-raid"]);
export function boxMaterial(box: Box, map: Pick<MapDefinition, "id">): ImpactMaterial {
  switch (box.kind) {
    case "wood": case "tree": case "log": case "stump": return "wood";
    case "brush": return "leaf";
    case "sandbag": return "sandbag";
    case "wire": case "gun": case "container": return "metal";
    case "concrete": case "barrier": case "building": return "concrete";
    case "bunker": return map.id === "zeppelin" ? "metal" : map.id === "fort-vaux" ? "stone" : "concrete";
    case "rubble":
      if (map.id === "spring-offensive" && box.landmark === "F") return "chalk";
      return brickCountry.has(map.id) ? "brick" : "stone";
    case "masonry": return brickCountry.has(map.id) ? "brick" : "stone";
  }
}

// The chips a struck material throws, if any. Water, cloth and sandbags only
// puff; sand only throws clods under a blast (impactStyles gives it no chips).
export function impactDebris(material: ImpactMaterial): DebrisKind | null {
  switch (material) {
    case "earth": case "mud": return "earth";
    case "chalk": return "chalk";
    case "sand": return "sand";
    case "stone": return "stone";
    case "brick": return "brick";
    case "concrete": return "concrete";
    case "wood": return "wood";
    case "leaf": return "leaf";
    case "metal": return "metal";
    default: return null;
  }
}

// A 4 m grid over the boxes, rebuilt when the box list or the destruction
// revision changes, so a burst of machine-gun fire costs a few cells each.
const cellSize = 4, tolerance = 0.15;
const grids = new WeakMap<MapDefinition, { boxes: Box[]; length: number; revision: number; cells: Map<number, Box[]> }>();
const cellKey = (ix: number, iz: number) => (ix + 2048) * 4096 + iz + 2048;
function boxGrid(map: MapDefinition) {
  const revision = map.destruction?.revision ?? 0;
  let grid = grids.get(map);
  if (!grid || grid.boxes !== map.boxes || grid.length !== map.boxes.length || grid.revision !== revision) {
    const cells = new Map<number, Box[]>();
    for (const b of map.boxes)
      for (let ix = Math.floor((b.x - b.w / 2 - tolerance) / cellSize); ix <= Math.floor((b.x + b.w / 2 + tolerance) / cellSize); ix++)
        for (let iz = Math.floor((b.z - b.d / 2 - tolerance) / cellSize); iz <= Math.floor((b.z + b.d / 2 + tolerance) / cellSize); iz++) {
          const key = cellKey(ix, iz), bucket = cells.get(key);
          if (bucket) bucket.push(b); else cells.set(key, [b]);
        }
    grid = { boxes: map.boxes, length: map.boxes.length, revision, cells };
    grids.set(map, grid);
  }
  return grid;
}

// The box whose surface lies nearest the point, among those it touches.
export function struckBox(map: MapDefinition, at: Vec & { y: number }): Box | null {
  const cell = boxGrid(map).cells.get(cellKey(Math.floor(at.x / cellSize), Math.floor(at.z / cellSize)));
  let best: Box | null = null, bestGap = Infinity;
  for (const b of cell ?? []) {
    if (b.kind === "building" && b.model) continue;
    const base = b.baseY ?? 0;
    const dx = Math.abs(at.x - b.x) - b.w / 2, dz = Math.abs(at.z - b.z) - b.d / 2;
    const dy = Math.max(base - at.y, at.y - (base + b.h));
    if (dx > tolerance || dz > tolerance || dy > tolerance) continue;
    // Inside: how close to a face. Outside: how far from the box.
    const gap = dx <= 0 && dz <= 0 && dy <= 0 ? -Math.max(dx, dz, dy) : Math.max(dx, dz, dy);
    if (gap < bestGap) { best = b; bestGap = gap; }
  }
  return best;
}

export interface ImpactContext {
  // A soldier the round struck, or a tank's plates.
  soldier?: boolean;
  tank?: boolean;
}
export function impactSurface(map: MapDefinition, at: Vec & { y: number }, context: ImpactContext = {}): ImpactMaterial {
  if (context.tank) return "metal";
  if (context.soldier) return "cloth";
  const box = struckBox(map, at);
  if (box) return boxMaterial(box, map);
  const ground = groundHeight(at.x, at.z, map);
  if (Math.abs(at.y - ground) < 0.4)
    for (const pond of craterPonds(map))
      if (Math.hypot(at.x - pond.x, at.z - pond.z) < pond.radius * 0.8 && Math.abs(at.y - pond.y) < 0.25) return "water";
  return groundMaterial(map);
}

// How a struck surface puffs: dust colour and weight, and whether it sparks.
// Speeds are metres per second back out of the face; lift is the vertical
// acceleration (negative falls, as sand and mud do).
export interface ImpactStyle {
  color: [number, number, number];
  alpha: number;
  puffs: number;
  size: number;
  grow: number;
  life: number;
  speed: number;
  rise: number;
  lift: number;
  chips: number;
  spark?: boolean;
}
export const impactStyles: Record<ImpactMaterial, ImpactStyle> = {
  earth: { color: [0.45, 0.38, 0.29], alpha: 0.55, puffs: 2, size: 0.12, grow: 0.5, life: 0.9, speed: 1.6, rise: 1.2, lift: -0.4, chips: 1 },
  mud: { color: [0.3, 0.26, 0.2], alpha: 0.65, puffs: 2, size: 0.1, grow: 0.25, life: 0.6, speed: 1.4, rise: 1.6, lift: -3, chips: 1 },
  chalk: { color: [0.86, 0.84, 0.78], alpha: 0.6, puffs: 3, size: 0.14, grow: 0.65, life: 1.2, speed: 1.6, rise: 1.1, lift: -0.2, chips: 2 },
  sand: { color: [0.74, 0.64, 0.47], alpha: 0.5, puffs: 2, size: 0.12, grow: 0.6, life: 1, speed: 1.5, rise: 1.2, lift: -0.8, chips: 0 },
  stone: { color: [0.66, 0.63, 0.58], alpha: 0.55, puffs: 2, size: 0.1, grow: 0.45, life: 1, speed: 1.8, rise: 0.6, lift: -0.2, chips: 2 },
  brick: { color: [0.62, 0.42, 0.34], alpha: 0.6, puffs: 2, size: 0.1, grow: 0.5, life: 1.1, speed: 1.8, rise: 0.6, lift: -0.2, chips: 2 },
  concrete: { color: [0.72, 0.71, 0.68], alpha: 0.55, puffs: 2, size: 0.1, grow: 0.45, life: 1, speed: 1.8, rise: 0.6, lift: -0.2, chips: 1, spark: true },
  wood: { color: [0.62, 0.52, 0.38], alpha: 0.35, puffs: 1, size: 0.08, grow: 0.3, life: 0.6, speed: 1.4, rise: 0.5, lift: -0.3, chips: 2 },
  leaf: { color: [0.45, 0.48, 0.32], alpha: 0.3, puffs: 1, size: 0.1, grow: 0.3, life: 0.7, speed: 1, rise: 0.4, lift: -0.5, chips: 2 },
  sandbag: { color: [0.7, 0.62, 0.47], alpha: 0.5, puffs: 2, size: 0.08, grow: 0.3, life: 1, speed: 0.4, rise: 0.1, lift: -1.4, chips: 0 },
  metal: { color: [0.4, 0.39, 0.37], alpha: 0.25, puffs: 1, size: 0.06, grow: 0.25, life: 0.5, speed: 1.2, rise: 0.4, lift: 0, chips: 0, spark: true },
  water: { color: [0.82, 0.86, 0.88], alpha: 0.55, puffs: 3, size: 0.08, grow: 0.3, life: 0.5, speed: 0.4, rise: 2.6, lift: -6, chips: 0 },
  cloth: { color: [0.45, 0.42, 0.36], alpha: 0.3, puffs: 1, size: 0.08, grow: 0.25, life: 0.5, speed: 0.8, rise: 0.3, lift: -0.2, chips: 0 },
};
