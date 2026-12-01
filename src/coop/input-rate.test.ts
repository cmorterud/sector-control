import { expect, it } from "vitest";
import { InputRate } from "./input-rate";
import { coopTickRate } from "./protocol";

it("accepts the normal input cadence and a short backlog after a network stall", () => {
  const rate = new InputRate(0);
  for (let frame = 0; frame < coopTickRate * 5; frame++)
    expect(rate.take(frame * 1000 / coopTickRate)).toBe(true);

  for (let frame = 0; frame < 15; frame++) expect(rate.take(5500)).toBe(true);
  expect(rate.take(5550)).toBe(true);
});

it("limits sustained traffic and caps the burst even after a long idle period", () => {
  const rate = new InputRate(0);
  for (let i = 0; i < 30; i++) expect(rate.take(0)).toBe(true);
  expect(rate.take(0)).toBe(false);
  expect(rate.take(20)).toBe(false);
  expect(rate.take(23)).toBe(true);
  expect(rate.take(23)).toBe(false);

  for (let i = 0; i < 30; i++) expect(rate.take(60000)).toBe(true);
  expect(rate.take(60000)).toBe(false);
});
