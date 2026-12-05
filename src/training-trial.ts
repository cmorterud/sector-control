// The Training Grounds time trial: the guided course run from the first
// station to flag C. Times are simulation ticks, so pauses, menus and loading
// between stations never count against the trainee.
import {ticksPerSecond} from "./weapon-heat";

export type MedalId = "gold" | "silver" | "bronze";
export interface Medal { id: MedalId; label: string; ticks: number }

const minutes = (m: number) => Math.round(m * 60 * ticksPerSecond);
// Provisional cut-offs. A clean run that walks every road leg at a sprint and
// wastes no shells or throws is about eight and a half minutes; gold asks for
// close to that, bronze for any steady first finish.
export const trialMedals: readonly Medal[] = [
  { id: "gold", label: "Gold", ticks: minutes(10) },
  { id: "silver", label: "Silver", ticks: minutes(14) },
  { id: "bronze", label: "Bronze", ticks: minutes(20) },
];
/** The developers' own best run, shown on the board. Unset until one is recorded. */
export const trainingDevTime: number | undefined = undefined;

export const medalFor = (ticks: number) => trialMedals.find(m => ticks <= m.ticks);
/** The best medal still within reach at this point of a run. */
export const nextMedal = (ticks: number) => trialMedals.find(m => ticks < m.ticks);

export function formatTrialTime(ticks: number) {
  const tenths = Math.floor(ticks / ticksPerSecond * 10);
  const m = Math.floor(tenths / 600), s = Math.floor(tenths / 10) % 60;
  return `${m}:${String(s).padStart(2, "0")}.${tenths % 10}`;
}

export interface TrialRecord { ticks: number; at: string }
const storageKey = "sector-control-training-times";
const kept = 5;
type Store = Pick<Storage, "getItem" | "setItem">;

export function trialTimes(storage?: Store): TrialRecord[] {
  try {
    const raw = JSON.parse(storage?.getItem(storageKey) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((r): r is TrialRecord => Number.isFinite(r?.ticks) && r.ticks > 0 && typeof r.at === "string")
        .sort((a, b) => a.ticks - b.ticks).slice(0, kept)
      : [];
  } catch { return []; }
}

/** Saves a finished run on this device. Returns the board and the run's place on it (0 = new best). */
export function recordTrialTime(ticks: number, storage?: Store, now = new Date()) {
  const previous = trialTimes(storage);
  const record = { ticks, at: now.toISOString() };
  const times = [...previous, record].sort((a, b) => a.ticks - b.ticks).slice(0, kept);
  try { storage?.setItem(storageKey, JSON.stringify(times)); } catch { /* Storage can be blocked. */ }
  const rank = times.indexOf(record);
  return { times, rank: rank < 0 ? undefined : rank, best: rank === 0, previousBest: previous[0]?.ticks };
}

/** The board shown after a run: this device's best times with the dev time among them. */
export function trialBoard(times: readonly TrialRecord[], latest?: TrialRecord, devTicks = trainingDevTime) {
  const rows: { label: string; ticks: number; latest?: boolean; dev?: boolean }[] =
    times.map(r => ({ label: new Date(r.at).toLocaleDateString(undefined, { month: "short", day: "numeric" }), ticks: r.ticks, latest: r === latest }));
  if (devTicks) rows.push({ label: "Dev time", ticks: devTicks, dev: true });
  return rows.sort((a, b) => a.ticks - b.ticks);
}
