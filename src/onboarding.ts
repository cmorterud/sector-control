// First-time players learn the game in the Training Grounds, not from a wall
// of text. A browser that has never finished the guided course opens the
// training camp from the bare landing page; any explicit link still works, so
// testers and shared battlefield links are never trapped.
import type { ControlHint } from "./control-hints";
import { trialTimes } from "./training-trial";

type Store = Pick<Storage, "getItem" | "setItem">;
const doneKey = "sector-control-training-done";

export function trainingDone(storage?: Store) {
  try { return storage?.getItem(doneKey) === "1" || trialTimes(storage).length > 0; } catch { return false; }
}
export function markTrainingDone(storage?: Store) {
  try { storage?.setItem(doneKey, "1"); } catch { /* Storage can be blocked. */ }
}

/** Whether this visit should open the Training Grounds instead of the default battlefield. */
export function startsInTraining(params: URLSearchParams, storage?: Store) {
  // Links, co-op rooms and every diagnostic or capture mode keep their own page.
  for (const key of ["map", "coop", "autoplay", "demo", "playtest", "perf", "profile"]) if (params.has(key)) return false;
  return !trainingDone(storage);
}

/** The HUD controls strip. Trained players keep only what their kit or vehicle adds. */
export function shownHints(hints: readonly ControlHint[], trained: boolean, inTraining: boolean) {
  return trained && !inTraining ? hints.filter(h => h.context) : [...hints];
}
