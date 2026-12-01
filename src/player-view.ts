import { switchPose, aimBlend } from "./weapon-handling";
import { weaponDesign } from "./weapon-design";
import { scoped } from "./loadouts";
import { eyeHeightOf } from "./crouch";
import { weaponAim } from "./recoil";
import type { Soldier, V3 } from "./simulation";
import type { WeaponKind } from "./weapons";

export const scopeFov = 2 * Math.atan(Math.tan(70 * Math.PI / 360) / 4) * 180 / Math.PI;
export const sightHeight = 0.1125;
export const firstPersonView = (p: Soldier, playerControlled = p.id === 0) =>
  playerControlled && p.hp > 0 && !!(p.command.firstPerson || p.command.aim);
export const sighted = (p: Soldier, tick: number, playerControlled = p.id === 0) =>
  firstPersonView(p, playerControlled) && p.command.aim && !switchPose(p,tick).active && !p.reloadAt &&
  !p.mantle && !p.melee && p.throwUntil <= tick && aimBlend(p,tick)>=.99999 && (!scoped(p) || tick - (p.aimSince ?? tick) >= 15);

export function viewDirection(yaw: number, pitch: number): V3 {
  return {
    x: Math.sin(yaw) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * Math.cos(pitch),
  };
}

export function viewWeaponPosition(ads: boolean, weapon?: WeaponKind): V3 {
  return ads
    ? { x: 0, y: -sightHeight, z: weapon === "serviceRifle" ? -0.4 : -0.32 }
    : { x: 0.18, y: -0.25, z: -0.45 };
}

export function raisedWeaponPosition(p:Soldier,tick:number):V3 {
  const hip=viewWeaponPosition(false,p.weapon),aim=viewWeaponPosition(true,p.weapon),blend=aimBlend(p,tick);
  return {x:hip.x+(aim.x-hip.x)*blend,y:hip.y+(aim.y-hip.y)*blend,z:hip.z+(aim.z-hip.z)*blend};
}

export const barrelEnd = (weapon: WeaponKind, weaponId?: string) =>
  weaponDesign({weapon,weaponId})?.muzzle ?? (weapon === "serviceRifle" ? -0.7 : weapon === "machineGun" ? -0.77 : weapon === "pistol" ? -0.38 : -0.575);

// Camera-local offsets use the same basis as PlayCanvas's lookAt camera.
export function viewToWorld(p: Soldier, local: V3): V3 {
  const { yaw, pitch } = weaponAim(p);
  const forward = viewDirection(yaw, pitch);
  const up = {
    x: -Math.sin(yaw) * Math.sin(pitch),
    y: Math.cos(pitch),
    z: Math.cos(yaw) * Math.sin(pitch),
  };
  return {
    x: p.x + Math.cos(yaw) * local.x + up.x * local.y - forward.x * local.z,
    y: p.y + eyeHeightOf(p) + (p.periscope?.lift ?? 0) + up.y * local.y - forward.y * local.z,
    z: p.z + Math.sin(yaw) * local.x + up.z * local.y - forward.z * local.z,
  };
}

export function viewMuzzle(p: Soldier, tick: number): V3 {
  const position = raisedWeaponPosition(p,tick);
  return viewToWorld(p, {
    x: position.x,
    y: position.y + 0.025,
    z: position.z + barrelEnd(p.weapon,p.weaponId),
  });
}

// Probe the visible barrel, including its thickness. Pullback is cosmetic;
// authoritative rounds still sweep from the unchanged muzzle and hit cover.
export function weaponPullback(eye: V3, muzzle: V3, forward: V3,
  ray: (from: V3, to: V3) => number) {
  let fraction = 1;
  for (const offset of [{ x: 0, y: 0, z: 0 },
    { x: 0.045, y: 0, z: 0 }, { x: -0.045, y: 0, z: 0 },
    { x: 0, y: 0.045, z: 0 }, { x: 0, y: -0.045, z: 0 }]) {
    fraction = Math.min(fraction, ray(
      { x: eye.x + offset.x, y: eye.y + offset.y, z: eye.z + offset.z },
      { x: muzzle.x + offset.x, y: muzzle.y + offset.y, z: muzzle.z + offset.z },
    ));
  }
  if (fraction >= 1) return 0;
  const depth = (muzzle.x - eye.x) * forward.x + (muzzle.y - eye.y) * forward.y + (muzzle.z - eye.z) * forward.z;
  return Math.max(0, depth * (1 - Math.max(0, fraction)) + 0.06);
}
