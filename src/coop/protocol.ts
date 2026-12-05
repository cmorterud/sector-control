import type { DestructionChange } from "../destruction";
import type { Emplacement } from "../emplacements";
import { fortVauxMap } from "../fort-vaux-map";
import { loadoutIds, type Loadout } from "../loadouts";
import { idle, type Command, type Event, type Game, type V3 } from "../simulation";
import type { LocalSoldierSnapshot, SoldierSnapshot } from "./soldier-snapshot";

export const coopProtocol = 9;
export const coopTickRate = 30;
export const snapshotTicks = 2;
export const reconnectMs = 30_000;
export const saluteCooldownTicks = 4 * coopTickRate;
export const saluteVisibleTicks = 3 * coopTickRate;
export const rallyCooldownTicks = 5 * coopTickRate;
export const rallyVisibleTicks = 8 * coopTickRate;
export const coopSeats = [0, 1] as const;
export type Seat = typeof coopSeats[number];
export const roomPattern = /^[A-Za-z0-9_-]{1,64}$/;

// Includes authored collision, spawns, sectors and geometry in the handshake.
let hash = 2166136261;
const authoredMap = JSON.stringify(fortVauxMap);
for (let i = 0; i < authoredMap.length; i++) hash = Math.imul(hash ^ authoredMap.charCodeAt(i), 16777619);
export const coopMapRevision = (hash >>> 0).toString(16);

export type Join = { type: "join"; version: number; mapRevision: string; kit: Loadout; resume?: string };
// ping: the sender's measured input round trip in ms, sent now and then so
// each player can see the other's connection.
export type Input = { type: "input"; sequence: number; command: Command; salute?: true; rally?: true; ping?: number };
export type RallyPoint = { tick: number; at: V3; beckon?: true };
export type RoundInput = Input & { round: number };
export type Rematch = { type: "rematch"; round: number; kit: Loadout | null };
export type Presence = readonly [boolean, boolean];
export type Pings = readonly [number | null, number | null];
export const maxReportedPing = 9999;
export type Cover = { revision: number; objects: DestructionChange["objects"] };
export type Snapshot = Pick<Game,
  "tick" | "duration" | "phase" | "winner" | "sectors" | "scores" |
  "projectiles" | "grenades" | "smokeClouds" | "charges" | "flames" | "weaponDrops" | "gas" |
  "mortars" | "reinforcements" | "stretchers"> & {
  emplacements: [number, Emplacement][];
  cover: Cover;
  players: SoldierSnapshot[];
  salutes: readonly [number, number];
  rallies: readonly [RallyPoint | null, RallyPoint | null];
};
export type RoomMessage =
  | { type: "waiting"; seat: Seat; token: string; ack: number }
  | { type: "state"; round: number; state: Snapshot; local: LocalSoldierSnapshot; ack: number; events: Event[];
      connected: Presence; pings: Pings }
  | { type: "rematch"; round: number; ready: Presence; connected: Presence; kit: Loadout | null }
  | { type: "error"; message: string };

const booleanKeys = [
  "sprint", "aim", "fire", "reload", "mantle", "grenade", "smoke", "melee", "crouch",
  "firstPerson", "interact", "deployGun", "packGun", "redeploy", "whistle",
] as const;
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function numberWithin(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}
function roundNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
export function readClientMessage(data: unknown): Join | RoundInput | Rematch | { type: "leave" } | undefined {
  if (typeof data !== "string" || data.length > 2048) return;
  let value: unknown;
  try { value = JSON.parse(data); } catch { return; }
  if (!record(value)) return;
  if (value.type === "leave") return { type: "leave" };
  if (value.type === "rematch" && roundNumber(value.round) &&
      (value.kit === null || typeof value.kit === "string" && loadoutIds.includes(value.kit as Loadout))) {
    return { type: "rematch", round: value.round, kit: value.kit as Loadout | null };
  }
  if (value.type === "join" && typeof value.version === "number" && typeof value.mapRevision === "string" &&
      typeof value.kit === "string" && loadoutIds.includes(value.kit as Loadout)) {
    if (value.resume !== undefined &&
        (typeof value.resume !== "string" || !/^[0-9a-f-]{36}$/.test(value.resume))) return;
    return { type: "join", version: value.version, mapRevision: value.mapRevision,
      kit: value.kit as Loadout, resume: value.resume };
  }
  if (value.type !== "input" || !roundNumber(value.round) || !roundNumber(value.sequence) ||
      !record(value.command)) return;
  const source = value.command;
  if (!numberWithin(source.x, -1.5, 1.5) || !numberWithin(source.z, -1.5, 1.5) ||
      !numberWithin(source.yaw, -Math.PI, Math.PI) || !numberWithin(source.pitch, -1.1, 1.1)) return;
  const command: Command = { ...idle(), x: source.x, z: source.z, yaw: source.yaw, pitch: source.pitch };
  for (const key of booleanKeys) {
    if (source[key] !== undefined && typeof source[key] !== "boolean") return;
    if (typeof source[key] === "boolean") command[key] = source[key];
  }
  if (source.equip === "primary" || source.equip === "sidearm") command.equip = source.equip;
  const input: RoundInput = { type: "input", round: value.round, sequence: value.sequence, command };
  if (value.salute === true) input.salute = true;
  if (value.rally === true) input.rally = true;
  // A malformed report is ignored rather than ejecting the player.
  if (Number.isSafeInteger(value.ping) && numberWithin(value.ping, 0, maxReportedPing)) input.ping = value.ping as number;
  return input;
}
