// How the body moves over a parapet, sill or wall during a mantle or vault
// (polish A3 PR 1). Presentation only: the simulation's mantlePosition still
// carries the root and its collision checks; this decides the limbs. Both
// hands plant on the edge (the rifle laid across it under the left), the
// chest goes over, a knee comes up onto the top and the body rolls over
// instead of floating along the path. A vault swings both legs over to one
// side. Climbing down, the hands hold the lip while the legs reach down.
//
// Angles are degrees in the rig's convention: body pitch negative leans
// forward, hip positive swings the thigh forward, knee negative bends it.

export type MantleKind = "up" | "down" | "vault";
export type MantlePose = {
  // Pelvis: lowered by `drop` metres, moved `ahead` metres forward (rig -z),
  // pitched, rolled and turned.
  drop: number;
  ahead: number;
  pitch: number;
  roll: number;
  yaw: number;
  // The chest lifts the head back up while the body is bent over.
  upper: number;
  legs: [{ hip: number; knee: number; ankle: number }, { hip: number; knee: number; ankle: number }];
  // How firmly each hand is planted on the edge (0..1): the free right hand,
  // and the left with the rifle laid across the edge under it.
  right: number;
  left: number;
  // Blend from the running pose into this one, and back out at the end.
  weight: number;
};

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  v = clamp(v);
  return v * v * (3 - 2 * v);
};
const window = (t: number, a: number, b: number, c: number, d: number) => smooth((t - a) / (b - a)) * (1 - smooth((t - c) / (d - c)));

// `side` (+1/-1) is which way a vaulting soldier swings his legs.
export function mantlePose(kind: MantleKind, t: number, side = 1): MantlePose {
  const weight = window(t, 0, .1, .9, 1);
  if (kind === "vault") {
    const plant = window(t, .12, .22, .62, .74);
    const cross = window(t, .26, .46, .66, .84);
    const tuck = cross;
    return {
      drop: .16 * cross, ahead: -.06 * cross,
      pitch: -12 * plant - 26 * cross, roll: side * 34 * cross, yaw: side * 18 * cross,
      upper: 8 * cross,
      legs: [
        { hip: 20 * plant + 85 * tuck, knee: -30 * plant - 105 * tuck, ankle: 20 * tuck },
        { hip: 20 * plant + 70 * tuck, knee: -30 * plant - 95 * tuck, ankle: 20 * tuck },
      ],
      right: plant, left: plant, weight,
    };
  }
  if (kind === "down") {
    // Crouch at the lip with both hands on it, lower away, then land on bent knees.
    const crouch = window(t, 0, .18, .3, .46);
    const hold = window(t, .06, .16, .36, .46);
    const land = window(t, .44, .54, .7, .95);
    return {
      drop: .22 * crouch + .3 * land, ahead: 0,
      pitch: -24 * crouch - 18 * land, roll: 0, yaw: 0,
      upper: 6 * crouch,
      legs: [
        { hip: 70 * crouch + 60 * land, knee: -110 * crouch - 95 * land, ankle: 40 * crouch + 35 * land },
        { hip: 55 * crouch + 50 * land, knee: -95 * crouch - 85 * land, ankle: 40 * crouch + 35 * land },
      ],
      right: hold, left: hold, weight,
    };
  }
  // Up: plant both hands, jump and pull the chest over, bring the right knee
  // up onto the top, roll forward over it and stand.
  const plant = window(t, .12, .24, .56, .7);
  const pull = window(t, .2, .4, .56, .76);
  // The legs stay tucked exactly as long as the sim lifts the feet (mantleFootLift).
  const knee = window(t, .44, .6, .82, 1);
  const trail = window(t, .34, .56, .82, 1);
  return {
    drop: .06 * pull + .06 * knee, ahead: -.12 * pull - .06 * knee,
    pitch: -14 * plant - 34 * pull - 12 * knee, roll: -4 * knee, yaw: 0,
    upper: 14 * pull,
    legs: [
      // The left trails, tucked to clear the edge as it comes over behind.
      { hip: 15 * plant + 80 * trail, knee: -20 * plant - 120 * trail, ankle: 25 * trail },
      { hip: 15 * plant + 105 * knee, knee: -20 * plant - 130 * knee, ankle: 30 * knee },
    ],
    right: plant, left: plant, weight,
  };
}

export function mantleKind(m: { vault?: boolean; from: { y: number }; to: { y: number } }): MantleKind {
  return m.vault ? "vault" : m.to.y > m.from.y ? "up" : "down";
}
