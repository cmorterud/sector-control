import { updateCrouch } from "../crouch";
import { supportHeight } from "../map";
import { advanceSoldierStride, type Command, type Game, type Soldier } from "../simulation";

/** What a walking step needs from the game; the client's copy and the room's both have it. */
export type Movement = Pick<Game, "tick" | "map" | "collision" | "rain" | "rainSince">;

/**
 * Whether a soldier's next steps follow from its inputs alone. Riding in a
 * tank, down and crawling, tending a comrade, climbing, hopping or falling,
 * the server's pose is drawn as it comes instead.
 */
export const walkingFreely = (p: Soldier) =>
  p.hp > 0 && !p.mantle && !p.hop && !p.fall && !p.melee && p.mountedGun === undefined &&
  p.tank === undefined && !p.downed && !p.tending;

/**
 * One input's walking step, as the server's tick takes it: the stance first
 * (crouch and prone, src/crouch.ts), then the stride and the ground under
 * it. Returns false, and moves nothing, for an input that starts a climb or a
 * bayonet lunge, whose path only the server knows.
 */
export function walkStep(movement: Movement, p: Soldier, command: Command) {
  if (command.mantle || command.melee) return false;
  movement.tick++;
  updateCrouch({ tick: movement.tick, map: movement.map, collision: movement.collision, emit() {} } as unknown as Game, p, command);
  advanceSoldierStride(movement, p, command);
  p.y = supportHeight(p.x, p.z, movement.map, p.y + 0.23, .45);
  return true;
}
