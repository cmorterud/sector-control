import type { BackdropBox } from "./backdrop";
import { groundHeight, type Box, type MapDefinition, type Vec } from "./map";

// Gallipoli out of graybox (polish E5 PR 1): holly-oak scrub in a few
// shapes, dugouts terraced into the gully sides with blanket doors, sandbag
// terrace walls, the dumps of ammunition boxes and tins behind each line, and
// the paths trodden up Monash Valley. Presentation only: nothing here
// collides or changes what the simulation reads.

const hash = (n: number) => {
  const s = Math.sin(n * 12.9898 + 4.1414) * 43758.5453;
  return s - Math.floor(s);
};
export const gallipoliDressed = (map: MapDefinition) => map.id === "gallipoli";

// Kermes (holly) oak: dense, dark, prickly bushes knee to chest high, the
// scrub that covered the Anzac gullies. Four shapes, picked per bush: a low
// spreading mound, an upright clump, a wind-cut bush leaning off the sea and
// a thin, half-dead one with bare stems. Lobes sway (the "scrub" kind);
// stems don't. Parts are in world space around the bush's footprint.
export type ScrubPart = {
  type: "sphere" | "cylinder"; at: [number, number, number]; size: [number, number, number];
  tint: string; rotation?: [number, number, number]; sway: boolean;
};
export const hollyOakTints = { dark: "#37422a", mid: "#46512f", dry: "#666342", stem: "#4a3f31" } as const;
export function hollyOakShape(seed: number) { return Math.abs(seed) % 4; }
export function hollyOakParts(b: Box, base: number, h: number, seed: number, stage = 0): ScrubPart[] {
  const parts: ScrubPart[] = [], shape = hollyOakShape(seed), r = (k: number) => hash(seed * 1.37 + k * 7.1);
  const lobe = (dx: number, dy: number, dz: number, w: number, hh: number, d: number, tint: string) =>
    // Rounded, never a flat pancake: a lobe stands at least 0.7 of its width.
    parts.push({ type: "sphere", at: [b.x + dx, base + dy, b.z + dz], size: [w, Math.max(hh, Math.min(w, d) * 0.7), d], tint, sway: true });
  const stem = (dx: number, dz: number, height: number, lean: number, yaw: number) =>
    parts.push({ type: "cylinder", at: [b.x + dx, base + height * 0.45, b.z + dz], size: [0.05, height, 0.05], tint: hollyOakTints.stem, rotation: [0, yaw, lean], sway: false });
  // A browned bush once it has been shot through or burnt.
  const green = (k: number) => (stage ? hollyOakTints.dry : r(k) < 0.5 ? hollyOakTints.dark : hollyOakTints.mid);
  const W = b.w, D = b.d;
  if (shape === 0) {
    // Low mound: a ring of flattened lobes round a higher middle.
    lobe(0, h * 0.55, 0, W * 0.7, h * 1.1, D * 0.7, green(0));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + r(i) * 0.8;
      lobe(Math.cos(a) * W * 0.3, h * 0.38, Math.sin(a) * D * 0.3, W * 0.42, h * 0.78, D * 0.42, green(i + 1));
    }
  } else if (shape === 1) {
    // Upright clump: lobes stacked on short stems.
    for (let i = 0; i < 3; i++) stem((r(10 + i) - 0.5) * W * 0.3, (r(20 + i) - 0.5) * D * 0.3, h * 0.7, (r(30 + i) - 0.5) * 24, r(40 + i) * 180);
    lobe(0, h * 0.45, 0, W * 0.55, h * 0.85, D * 0.55, green(0));
    lobe(W * 0.08, h * 0.95, -D * 0.05, W * 0.42, h * 0.62, D * 0.42, green(1));
    lobe(-W * 0.22, h * 0.6, D * 0.18, W * 0.36, h * 0.6, D * 0.38, green(2));
    lobe(W * 0.2, h * 0.5, D * 0.15, W * 0.32, h * 0.55, D * 0.32, green(3));
  } else if (shape === 2) {
    // Wind-cut: long and low on the side away from the sea (west), lifting east.
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      lobe((t - 0.5) * W * 0.8, h * (0.35 + t * 0.3), (r(50 + i) - 0.5) * D * 0.3, W * 0.4, h * (0.7 + t * 0.4), D * (0.55 - t * 0.1), green(i));
    }
  } else {
    // Thin and half dead: a few small lobes on a tangle of bare stems.
    for (let i = 0; i < 5; i++) stem((r(60 + i) - 0.5) * W * 0.6, (r(70 + i) - 0.5) * D * 0.6, h * (0.6 + r(80 + i) * 0.5), (r(90 + i) - 0.5) * 50, r(100 + i) * 180);
    for (let i = 0; i < 3; i++)
      lobe((r(110 + i) - 0.5) * W * 0.5, h * (0.5 + r(120 + i) * 0.4), (r(130 + i) - 0.5) * D * 0.5, W * 0.3, h * 0.5, D * 0.3, i === 2 ? hollyOakTints.dry : green(i));
  }
  return parts;
}

// ---------------------------------------------------------------------------
// Monash Valley runs north to south behind Plugge's Plateau
// (src/gallipoli-terrain.ts); its centre line wanders with z.
export const monashCentre = (z: number) => -21 + 2.5 * Math.sin(z * 0.06);

// Paths trodden by the traffic up from the beach: up Shrapnel Gully into
// Monash Valley and along its floor, and up the two lanes toward the ridge.
// Worn into the ground texture (src/ground-surface.ts).
export function gallipoliPaths(): Vec[][] {
  const valley: Vec[] = [];
  for (let z = -30; z <= 30; z += 5) valley.push({ x: monashCentre(z) + Math.sin(z * 0.4) * 0.8, z });
  return [
    valley,
    // Shrapnel Gully, from the cove into the valley's south end.
    [{ x: -74, z: 20 }, { x: -60, z: 19 }, { x: -46, z: 20 }, { x: -34, z: 22 }, { x: valley[valley.length - 1].x, z: 26 }],
    // Up the north lane from North Beach.
    [{ x: -76, z: -12 }, { x: -64, z: -18 }, { x: -52, z: -30 }, { x: -38, z: -34 }, { x: monashCentre(-30), z: -30 }],
    // Out of the valley's head toward the Nek and Lone Pine.
    [{ x: monashCentre(-30), z: -30 }, { x: -12, z: -36 }, { x: -2, z: -40 }],
    [{ x: monashCentre(30), z: 30 }, { x: -10, z: 36 }, { x: 0, z: 40 }],
  ];
}

// Dugouts cut into the valley's sides: a terrace of spoil, a sandbag wall
// along its edge, a timber frame and a blanket hung as the door. Facing
// across the valley.
export type Dugout = { x: number; z: number; floor: number; facing: 1 | -1 };
export function gallipoliDugouts(map: MapDefinition): Dugout[] {
  if (!gallipoliDressed(map)) return [];
  const out: Dugout[] = [];
  for (const z of [-26, -19, -11, -3, 5, 12, 20, 27])
    for (const facing of [1, -1] as const) {
      // The west wall faces east (+1); the east wall west (-1).
      const c = monashCentre(z), floor = groundHeight(c, z, map);
      if (hash(z * 3.1 + facing) < 0.25) continue; // not every spot
      for (let off = 3; off < 12; off += 0.25) {
        const x = c - facing * off, y = groundHeight(x, z, map);
        if (y - floor < 1.4) continue;
        // Cut it into the slope here: the terrace is at this height.
        out.push({ x, z, floor: y - 0.15, facing });
        break;
      }
    }
  return out;
}
export function dugoutParts(g: Dugout): BackdropBox[] {
  const f = g.facing, out: BackdropBox[] = [], k = Math.round(g.x * 13 + g.z * 7);
  const bag = ["#9a8a66", "#8c7c5a", "#a39370"];
  // Spoil terrace thrown out in front, mostly buried in the slope.
  out.push({ x: g.x + f * 0.9, y: g.floor - 0.62, z: g.z, w: 1.7, h: 0.64, d: 2.9, color: "#86704f" });
  // Sandbag cheek walls running back into the slope either side of the door,
  // stepping down as the ground rises, so the dugout sits in the hillside.
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++)
      out.push({ x: g.x - f * (0.15 + i * 0.5), y: g.floor - 0.05, z: g.z + s * 0.82, w: 0.5, h: 1.5 - i * 0.28, d: 0.36, yaw: (hash(k + s * 9 + i) - 0.5) * 0.1, color: bag[(i + (s > 0 ? 1 : 0)) % 3] });
  // Sandbag wall along the terrace edge, two courses, one gap.
  for (let i = 0; i < 5; i++) {
    if (i === 2) continue;
    out.push({ x: g.x + f * 1.6, y: g.floor, z: g.z + (i - 2) * 0.56, w: 0.32, h: 0.2, d: 0.52, yaw: (hash(k + i) - 0.5) * 0.15, color: bag[i % 3] });
    out.push({ x: g.x + f * 1.6, y: g.floor + 0.19, z: g.z + (i - 2) * 0.56 + 0.12, w: 0.3, h: 0.19, d: 0.5, color: bag[(i + 1) % 3] });
  }
  // The doorway: dark mouth, posts, lintel and the blanket.
  out.push({ x: g.x - f * 0.05, y: g.floor, z: g.z, w: 0.1, h: 1.45, d: 1.1, color: "#1d1a15" });
  for (const s of [-1, 1]) out.push({ x: g.x + f * 0.05, y: g.floor, z: g.z + s * 0.6, w: 0.12, h: 1.55, d: 0.12, color: "#5d4b36" });
  out.push({ x: g.x + f * 0.05, y: g.floor + 1.5, z: g.z, w: 0.16, h: 0.14, d: 1.45, color: "#5d4b36" });
  out.push({ x: g.x + f * 0.1, y: g.floor + 0.15, z: g.z + (hash(k) - 0.5) * 0.1, w: 0.03, h: 1.32, d: 0.95, color: hash(k * 2) < 0.5 ? "#6b5e4a" : "#5a5550" });
  // A roof of iron sheet or groundsheet from the lintel back to the slope,
  // earthed over and weighted with bags.
  out.push({ x: g.x - f * 0.75, y: g.floor + 1.5, z: g.z, w: 2.0, h: 0.05, d: 2.0, lean: -f * 0.1, color: hash(k * 3) < 0.5 ? "#6d6a5f" : "#4e5340" });
  out.push({ x: g.x - f * 1.0, y: g.floor + 1.52, z: g.z, w: 1.3, h: 0.12, d: 1.8, lean: -f * 0.1, color: "#8f7a57" });
  out.push({ x: g.x - f * 0.2, y: g.floor + 1.55, z: g.z - 0.5, w: 0.3, h: 0.18, d: 0.48, color: bag[0] });
  out.push({ x: g.x - f * 0.3, y: g.floor + 1.55, z: g.z + 0.55, w: 0.3, h: 0.18, d: 0.48, color: bag[2] });
  return out;
}

// Dumps behind each side's lines: ammunition boxes stacked by the beach and
// in the valley, biscuit tins, and heaps of empty jam and bully-beef tins. The
// Ottoman dump sits on the reverse slope behind their rear line.
export type Dump = { x: number; z: number; team: "blue" | "red" };
export const gallipoliDumps: Dump[] = [
  { x: -80, z: -36, team: "blue" }, { x: -80, z: 22, team: "blue" }, { x: -79, z: 52, team: "blue" },
  { x: -18, z: -16, team: "blue" }, { x: -22, z: 14, team: "blue" },
  { x: 88, z: -24, team: "red" }, { x: 90, z: 22, team: "red" }, { x: 98, z: -14, team: "red" },
];
export function dumpParts(map: MapDefinition, d: Dump): BackdropBox[] {
  const out: BackdropBox[] = [], k = Math.round(d.x * 31 + d.z * 17);
  const y = (dx: number, dz: number) => groundHeight(d.x + dx, d.z + dz, map) - 0.02;
  const box = d.team === "blue" ? ["#5a5a44", "#6a6448"] : ["#5b5040", "#6b5d45"];
  // Ammunition boxes, a low stack of two layers.
  for (let i = 0; i < 6; i++) {
    const dx = (i % 3) * 0.5 - 0.5, dz = Math.floor(i / 3) * 0.32 - 0.16;
    out.push({ x: d.x + dx, y: y(dx, dz), z: d.z + dz, w: 0.46, h: 0.22, d: 0.28, yaw: (hash(k + i) - 0.5) * 0.12, color: box[i % 2] });
  }
  for (let i = 0; i < 3; i++)
    out.push({ x: d.x + (i - 1) * 0.5, y: y((i - 1) * 0.5, 0) + 0.22, z: d.z, w: 0.46, h: 0.22, d: 0.28, yaw: (hash(k + 10 + i) - 0.5) * 0.2, color: box[(i + 1) % 2] });
  // Biscuit tins (square, bright) and a heap of empties beside the stack.
  for (let i = 0; i < 3; i++)
    out.push({ x: d.x + 1.2, y: y(1.2, (i - 1) * 0.3), z: d.z + (i - 1) * 0.3, w: 0.26, h: 0.3, d: 0.26, yaw: hash(k + 20 + i), color: "#8e8a7c" });
  for (let i = 0; i < 14; i++) {
    const a = hash(k + 30 + i) * Math.PI * 2, r = Math.sqrt(hash(k + 50 + i)) * 0.7, dx = -1.3 + Math.cos(a) * r, dz = Math.sin(a) * r;
    out.push({
      x: d.x + dx, y: y(dx, dz) + (r < 0.3 ? 0.08 : 0), z: d.z + dz, w: 0.08, h: 0.1, d: 0.08,
      yaw: hash(k + 70 + i) * 3, lean: hash(k + 90 + i) < 0.5 ? 1.5 : 0, color: i % 3 ? "#7c7466" : "#9a6b3a",
    });
  }
  return out;
}

export function gallipoliDressingBoxes(map: MapDefinition): BackdropBox[] {
  if (!gallipoliDressed(map)) return [];
  return [...gallipoliDugouts(map).flatMap(dugoutParts), ...gallipoliDumps.flatMap((d) => dumpParts(map, d))];
}

// One bush as one mesh (one draw, merged further by the cover batch): its
// lobes and stems in the bush's frame, centred on its footprint at its foot,
// with vertex colours and the wind stream (src/wind.ts). The weight rises
// with height so the crown moves and the foot stays put; stems stay still.
export type ScrubMesh = { positions: number[]; normals: number[]; colors: number[]; indices: number[]; sway: number[] };
const unitSphere = (() => {
  const positions: number[] = [], indices: number[] = [], lat = 6, lon = 9;
  for (let i = 0; i <= lat; i++) {
    const t = (i / lat) * Math.PI;
    for (let j = 0; j <= lon; j++) {
      const p = (j / lon) * Math.PI * 2;
      positions.push(Math.sin(t) * Math.cos(p) * 0.5, Math.cos(t) * 0.5, Math.sin(t) * Math.sin(p) * 0.5);
    }
  }
  for (let i = 0; i < lat; i++)
    for (let j = 0; j < lon; j++) {
      const a = i * (lon + 1) + j, b = a + lon + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  return { positions, normals: positions.map((v) => v * 2), indices };
})();
const unitStem = (() => {
  const positions: number[] = [], normals: number[] = [], indices: number[] = [], n = 5;
  for (let j = 0; j <= n; j++) {
    const p = (j / n) * Math.PI * 2, x = Math.cos(p), z = Math.sin(p);
    positions.push(x * 0.5, -0.5, z * 0.5, x * 0.5, 0.5, z * 0.5);
    normals.push(x, 0, z, x, 0, z);
  }
  for (let j = 0; j < n; j++) indices.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 2, j * 2 + 1, j * 2 + 3);
  return { positions, normals, indices };
})();
const linearTint = (hex: string) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
export function hollyOakMesh(parts: ScrubPart[], origin: { x: number; y: number; z: number }, height: number, phase: (x: number, y: number, z: number) => number): ScrubMesh {
  const out: ScrubMesh = { positions: [], normals: [], colors: [], indices: [], sway: [] };
  for (const part of parts) {
    const unit = part.type === "sphere" ? unitSphere : unitStem, first = out.positions.length / 3, tint = linearTint(part.tint);
    const [sx, sy, sz] = part.size, [ox, oy, oz] = part.at;
    const lean = ((part.rotation?.[2] ?? 0) * Math.PI) / 180, yaw = ((part.rotation?.[1] ?? 0) * Math.PI) / 180;
    const cl = Math.cos(lean), sl = Math.sin(lean), cy = Math.cos(yaw), syw = Math.sin(yaw);
    const turn = (x: number, y: number, z: number) => {
      const lx = x * cl - y * sl, ly = x * sl + y * cl;
      return [lx * cy + z * syw, ly, -lx * syw + z * cy];
    };
    for (let i = 0; i < unit.positions.length; i += 3) {
      const p = turn(unit.positions[i] * sx, unit.positions[i + 1] * sy, unit.positions[i + 2] * sz);
      const x = ox - origin.x + p[0], y = oy - origin.y + p[1], z = oz - origin.z + p[2];
      // Normals of a scaled sphere: divide by the scale, then turn.
      const n = turn(unit.normals[i] / sx, unit.normals[i + 1] / sy, unit.normals[i + 2] / sz), length = Math.hypot(...n) || 1;
      out.positions.push(x, y, z);
      out.normals.push(n[0] / length, n[1] / length, n[2] / length);
      const shade = 0.82 + 0.18 * Math.max(0, Math.min(1, y / Math.max(0.1, height)));
      out.colors.push(tint[0] * shade, tint[1] * shade, tint[2] * shade, 1);
      const up = part.sway ? Math.max(0, Math.min(1, y / Math.max(0.1, height))) : 0;
      out.sway.push(up * up, 0.1 * up, phase(origin.x + x, origin.y + y, origin.z + z), 0);
    }
    for (const i of unit.indices) out.indices.push(first + i);
  }
  return out;
}
