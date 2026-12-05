import { expect, test } from "vitest";
import { meleeRules, type MeleeAttack } from "./melee";
import { meleeBody, parryFlinch, parryTicks } from "./melee-pose";

const attack = (kind: MeleeAttack["kind"]): MeleeAttack => {
  const rule = meleeRules[kind];
  return { kind, startTick: 100, strikeTick: 100 + rule.windup, endTick: 100 + rule.duration, yaw: 0, struck: false };
};

test("a bayonet thrust gathers back, then lunges forward and down over the front foot at the strike", () => {
  const a = attack("bayonet");
  const gathered = meleeBody(a, a.strikeTick - 3), struck = meleeBody(a, a.strikeTick + 1);
  expect(gathered.ahead).toBeLessThan(0);
  expect(gathered.reach).toBeLessThan(0);
  expect(struck.ahead).toBeGreaterThan(.25);
  expect(struck.drop).toBeGreaterThan(.07);
  expect(struck.lean).toBeGreaterThan(12);
  expect(struck.reach).toBeGreaterThan(.03);
  const done = meleeBody(a, a.endTick);
  expect(Math.abs(done.ahead)).toBeLessThan(.02);
  expect(meleeBody(a, a.startTick).ahead).toBe(0);
});

test("a butt-stroke winds across the body, drives the butt up through the strike and follows through", () => {
  const a = attack("butt");
  const wound = meleeBody(a, a.strikeTick - 3), struck = meleeBody(a, a.strikeTick + 1), follow = meleeBody(a, a.strikeTick + 5);
  expect(wound.twist).toBeLessThan(-15);
  expect(struck.rifleLift).toBeGreaterThan(.05);
  expect(follow.twist).toBeGreaterThan(20);
  expect(Math.abs(meleeBody(a, a.endTick).twist)).toBeLessThan(2);
  // A charge keeps its own levelled-bayonet run.
  expect(meleeBody({ ...attack("charge"), struck: true }, 110)).toEqual(meleeBody(attack("charge"), 100));
});

test("the struck man is rocked back with his rifle knocked across him, then recovers", () => {
  expect(parryFlinch(-1)).toBeNull();
  expect(parryFlinch(parryTicks)).toBeNull();
  const peak = parryFlinch(2)!;
  expect(peak.back).toBeGreaterThan(.1);
  expect(peak.rifleRoll).toBeGreaterThan(30);
  expect(parryFlinch(parryTicks - 1)!.back).toBeLessThan(.02);
});
