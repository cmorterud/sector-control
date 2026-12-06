// Service insignia on your own sleeve, in first person only: the parts of
// the uniform the player actually sees. Positions are in forearm space like
// viewCuffParts (src/soldier-kit.ts): y runs up the forearm from the wrist.
// Only the left forearm (the hand on the handguard) is in view, so
// everything earned is worn there: overseas service chevrons above the cuff,
// gold wound stripes nearer the elbow and, above them, the crossed rifles of
// the skill-at-arms badge for a gold time on the Training course.
// (The British Army wore chevrons on the right sleeve; the French wore their
// front chevrons on the left. A deliberate liberty, so they can be seen.)
import { noInsignia, type Insignia } from "./career";
import type { KitPart } from "./soldier-kit";

// The live player's insignia, set by main before each deployment.
export const viewInsignia: Insignia = { ...noInsignia };

const brass = "#c9a544", blue = "#2f4f86", worsted = "#d8c27a";

/** Parts for the left forearm. sleeve: the forearm's half widths across and front to back. */
export function insigniaParts(insignia: Insignia, sleeve: { x: number; z: number } = { x: 0.073, z: 0.086 }): KitPart[] {
  const parts: KitPart[] = [];
  // The outer face of the forearm as it is held, toward the camera: +x.
  const top = (y: number, across: number, lift = 0.004): [number, number, number] => [sleeve.x + lift, y, across];
  // Small inverted chevrons, one per year, stacked up the sleeve. Service
  // from 1915 on was marked in blue (red was for 1914).
  for (let i = 0; i < insignia.serviceChevrons; i++)
    for (const arm of [-1, 1])
      parts.push({ name: "service chevron", at: top(0.088 + i * 0.016, arm * 0.0095), size: [0.006, 0.007, 0.026], tint: blue, shape: "pouch", rotation: [arm * 38, 0, 0] });
  // Two-inch gold braid strips side by side, upright.
  const n = insignia.woundStripes;
  for (let i = 0; i < n; i++)
    parts.push({ name: "wound stripe", at: top(0.172, (i - (n - 1) / 2) * 0.014), size: [0.006, 0.045, 0.007], tint: brass, shape: "pouch" });
  // Two small rifles crossed in an X, worked in worsted on the sleeve.
  if (insignia.crossedRifles)
    for (const arm of [-1, 1])
      parts.push({ name: "crossed rifles", at: top(0.232, 0), size: [0.005, 0.042, 0.005], tint: worsted, shape: "pouch", rotation: [arm * 40, 0, 0] });
  return parts;
}
