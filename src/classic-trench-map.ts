// Ypres on its original, narrower layout (about 45 m of no man's land, 160 m
// deep): the trench fixture for the movement, earth, weapon and physics tests
// written against its coordinates. Tests only; never offered as a battlefield,
// and nothing the game ships imports it.
import type { MapDefinition } from "./map";
import { buildTrenchMap } from "./trench-map";

export const classicTrenchMap = buildTrenchMap(0);
// Ypres at night on the same classic layout (src/night-map.ts).
export const classicNightRaidMap: MapDefinition = { ...classicTrenchMap, id: "night-raid", name: "Ypres at night", night: { sight: 15 } };
