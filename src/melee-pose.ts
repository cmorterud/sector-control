import type { MeleeAttack } from "./melee";

// Close combat with intent (polish A3 PR 2). Presentation only: reach, timing
// and damage stay in melee.ts. A bayonet thrust is a lunge: the body drives
// forward and down over the front foot (the planted feet bend to suit) and
// the arms punch the rifle out, then pull it back. A butt-stroke winds the
// rifle back across the body, drives the butt forward and up through the
// strike and follows through past it. The struck man flinches back from the
// blow with his rifle knocked across his chest.

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => {
  v = clamp(v);
  return v * v * (3 - 2 * v);
};

export type MeleeBody = {
  // Pelvis: metres forward and down, body lean (degrees, + is forward here
  // and applied as -pitch), and chest twist (+ turns left).
  ahead: number;
  drop: number;
  lean: number;
  twist: number;
  // Extra rifle reach forward (metres) and turn for the butt-stroke
  // (degrees: yaw swings the butt round, pitch lifts it).
  reach: number;
  rifleYaw: number;
  riflePitch: number;
  rifleLift: number;
};
const still: MeleeBody = { ahead: 0, drop: 0, lean: 0, twist: 0, reach: 0, rifleYaw: 0, riflePitch: 0, rifleLift: 0 };

export function meleeBody(a: MeleeAttack, tick: number): MeleeBody {
  if (a.kind === "charge") return still;
  const age = tick - a.startTick, hit = a.strikeTick - a.startTick, end = a.endTick - a.startTick;
  // Gather (draw back), drive (to the strike), hold a beat, recover.
  const gather = ease(age / Math.max(1, hit - 3)) * (1 - ease((age - (hit - 3)) / 3));
  const drive = ease((age - (hit - 3)) / 3) * (1 - ease((age - hit - 3) / Math.max(1, (end - hit) * .6)));
  if (a.kind === "bayonet")
    return {
      ahead: -.06 * gather + .3 * drive, drop: .02 * gather + .1 * drive,
      lean: -3 * gather + 16 * drive, twist: 10 * gather - 6 * drive,
      reach: -.08 * gather + .16 * drive, rifleYaw: 0, riflePitch: 0, rifleLift: 0,
    };
  // Butt-stroke: wind right, drive through, follow through left, recover.
  const through = ease((age - (hit - 3)) / 5) * (1 - ease((age - hit - 4) / Math.max(1, end - hit - 4)));
  return {
    ahead: .16 * drive, drop: .05 * drive,
    lean: 4 * gather + 12 * drive, twist: -28 * gather + 40 * through,
    reach: .1 * drive, rifleYaw: 25 * gather - 30 * through, riflePitch: -8 * gather + 14 * drive, rifleLift: .1 * drive,
  };
}

// The struck man: rocked back half a step, chest turned away, rifle knocked
// across his body. `age` is ticks since the blow (melee stagger).
export const parryTicks = 14;
export function parryFlinch(age: number) {
  if (age < 0 || age >= parryTicks) return null;
  // Sharp onset over two ticks, slower recovery.
  const k = age < 2 ? age / 2 : Math.pow(1 - (age - 2) / (parryTicks - 2), 1.5);
  return { back: .2 * k, pitch: 16 * k, twist: -22 * k, roll: 6 * k, rifleRoll: 55 * k, rifleLift: .12 * k };
}
