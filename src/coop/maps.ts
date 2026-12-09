import type { MapDefinition } from "../map";
import type { CoopMapId } from "./protocol";

// The co-op Worker loads a battlefield when a room first fights on it: built
// all at once, the maps took seconds of start-up, past what a Worker allows.
const loaders: Record<CoopMapId, () => Promise<MapDefinition>> = {
  "fort-vaux": async () => (await import("../fort-vaux-map")).fortVauxMap,
  zeppelin: async () => (await import("../zeppelin-map")).zeppelinMap,
  trenches: async () => (await import("../trench-map")).ypresMap,
  "night-raid": async () => (await import("../night-map")).nightRaidMap,
  village: async () => (await import("../village-map")).villageOffensiveMap,
  verdun: async () => (await import("../verdun-map")).verdunOffensiveMap,
  "spring-offensive": async () => (await import("../spring-offensive-map")).springOffensiveMap,
  gallipoli: async () => (await import("../gallipoli-map")).gallipoliMap,
  headland: async () => (await import("../headland-map")).headlandMap,
};
export const loadCoopMap = (id: CoopMapId) => loaders[id]();
