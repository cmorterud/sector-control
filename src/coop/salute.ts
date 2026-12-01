import type { Soldier } from "../simulation";
import { switchPose } from "../weapon-handling";
import { weaponProfile } from "../weapons";

export const saluteDurationTicks = 21;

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
