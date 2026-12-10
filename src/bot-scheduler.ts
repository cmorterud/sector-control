// One place that says when a bot's recurring jobs run and how much bot work a
// tick has done.
//
// Two things used to be scattered through the bot code: the stagger that
// spreads a periodic job over the ticks by soldier id (`tick % n === id % n`),
// and separate per-tick work counters for the jobs that can be put off (a
// village replan, a tank's route plan). They live here so that every layer of
// the bot brain draws on the same clock and the same budget, and so that the
// work a tick did can be read back as plain counts: the counts are the same on
// every machine for a seeded round, which a time in milliseconds never is.
//
// Work is counted in units. A unit is one route node expanded by a search;
// five ground samples of a walk check make a unit, as they did for the village
// replan budget (src/village-tactics.ts), and a tank hull check makes two (34
// ground samples and the obstacle tests, 20-25 µs against 7-13 µs a node,
// 2026-12-09). On the machine those were measured on a thousand units are some
// 10 ms.
export const botWorkRules = {
  samplesPerUnit: 5,
  unitsPerTankCheck: 2,
};

export type BotWorkKind =
  // Everything a bot's own decision searched and walked (botCommand).
  | "think"
  // The part of it spent on village replans, which wait when the tick is busy.
  | "villageReplan"
  // Tank route plans, in units (hull checks × unitsPerTankCheck).
  | "tankRoute"
  // Redrawing a side's shared picture (src/hive-picture.ts).
  | "picture"
  // The part of thinking spent planning a way out of a barrage, which waits
  // when the tick is busy (src/artillery.ts).
  | "evade"
  // A squad's one shared route, searched a slice a tick (src/hive-section.ts).
  | "squadRoute";

// True on the ticks a job with this period falls due for this id: once every
// `period` ticks, the ids spread evenly over them.
export function dueOn(tick: number, id: number, period: number): boolean {
  return period <= 1 || tick % period === id % period;
}

export class BotScheduler {
  // The tick the ledger below belongs to.
  private at = -1;
  private spent: Record<BotWorkKind, number> = { think: 0, villageReplan: 0, tankRoute: 0, picture: 0, evade: 0, squadRoute: 0 };
  // The tick each bot last made its own decision, by soldier id.
  private thought = new Map<number, number>();
  // Running totals since the round began, for tests and the perf tools.
  ticks = 0;
  total = 0;
  peak = 0;
  peakTick = -1;

  // Starts a tick's ledger. Asking about another tick starts it too, so code
  // that runs outside Game.step (tests, tools) still sees a fresh count.
  begin(tick: number) {
    if (tick === this.at) return;
    this.close();
    this.at = tick;
    this.spent.think = this.spent.villageReplan = this.spent.tankRoute = this.spent.picture = this.spent.evade = this.spent.squadRoute = 0;
  }
  private close() {
    if (this.at < 0) return;
    const units = this.unitsThisTick();
    this.ticks++;
    this.total += units;
    if (units > this.peak) { this.peak = units; this.peakTick = this.at; }
  }
  charge(tick: number, kind: BotWorkKind, units: number) {
    this.begin(tick);
    this.spent[kind] += units;
  }
  used(tick: number, kind: BotWorkKind): number {
    this.begin(tick);
    return this.spent[kind];
  }
  // All bot work of the current tick. A village replan is part of a bot's
  // thinking, so it isn't added twice.
  unitsThisTick(): number {
    return this.spent.think + this.spent.tankRoute + this.spent.picture + this.spent.squadRoute;
  }
  // Totals up to and including the tick in hand.
  summary() {
    const units = this.unitsThisTick();
    const ticks = this.ticks + (this.at >= 0 ? 1 : 0);
    const peak = Math.max(this.peak, units);
    return { ticks, total: this.total + units, average: (this.total + units) / Math.max(1, ticks), peak,
      peakTick: units > this.peak ? this.at : this.peakTick };
  }

  // In big battles each bot decides every `stride` ticks, the ids spread over
  // them, and carries its last order in between. A bot that did not decide
  // on the tick before (it was dead, crewing a tank, or driven by something
  // else) decides now whatever its turn.
  thinksOn(tick: number, id: number, stride: number): boolean {
    return stride <= 1 || (tick + id) % stride === 0 || this.thought.get(id) !== tick - 1;
  }
  thoughtOn(tick: number, id: number) {
    this.thought.set(id, tick);
  }
}
