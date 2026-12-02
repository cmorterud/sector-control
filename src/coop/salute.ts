import type { Soldier } from "../simulation";
import { switchPose } from "../weapon-handling";
import { weaponProfile } from "../weapons";
import { coopSeats, type Seat, type Snapshot } from "./protocol";

export const saluteDurationTicks = 21;
const voiceOnsetTicks = 3;
const voiceLatestTicks = 11;

export class SaluteVoices {
  private seen: [number, number] = [-1, -1];

  reset(salutes: Snapshot["salutes"]) {
    this.seen = [...salutes];
  }

  step(tick: number, salutes: Snapshot["salutes"], play?: (seat: Seat) => void) {
    for (const seat of coopSeats) {
      const start = salutes[seat], age = tick - start;
      if (start < 0 || start <= this.seen[seat] || age < voiceOnsetTicks) continue;
      this.seen[seat] = start;
      if (age <= voiceLatestTicks) play?.(seat);
    }
  }
}

export function saluteActive(start: number | undefined, tick: number) {
  return start !== undefined && start >= 0 && tick >= start && tick < start + saluteDurationTicks;
}

export function saluteHandsFree(p: Soldier, tick: number) {
  const cycling = p.weapon === "serviceRifle" && tick - p.lastShotAt < weaponProfile(p).shotTicks;
  return p.hp > 0 && !p.unarmed && !p.reloadAt && !p.mantle && !p.melee && p.throwUntil <= tick &&
    p.mountedGun === undefined && p.tank === undefined && !cycling && !switchPose(p, tick).active;
}

const ease = (value: number) => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

export function salutePose(start: number | undefined, tick: number) {
  if (start === undefined || !saluteActive(start, tick)) return;
  const progress = (tick - start) / saluteDurationTicks;
  return {
    lift: ease(progress / .28) * (1 - ease((progress - .60) / .40)),
    punch: ease((progress - .18) / .15) * (1 - ease((progress - .37) / .25)),
  };
}

export type SalutePose = NonNullable<ReturnType<typeof salutePose>>;
