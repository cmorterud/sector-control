import { expect, it } from "vitest";
import { villageMap, villageOffensiveMap } from "./village-map";
import { backdropScenery, monsBelfry } from "./backdrop";

it("gives every objective a landmark that stands out", () => {
  const tall = (b: (typeof villageMap.boxes)[number]) => (b.baseY ?? 0) + b.h;
  for (const flag of [...villageOffensiveMap.sectors, ...villageMap.sectors]) {
    const near = villageMap.boxes.filter((b) => b.landmark && Math.hypot(b.x - flag.x, b.z - flag.z) < 30);
    expect(near.length, flag.name).toBeGreaterThan(0);
  }
  const height = (id: string) => tall(villageMap.boxes.find((b) => b.id === id)!);
  expect(height("village-pottery-chimney")).toBeGreaterThan(18);
  expect(height("village-church-tower")).toBeGreaterThan(15);
  expect(height("village-station-tower-spike")).toBeGreaterThan(17);
  expect(height("village-headframe-wheel")).toBeGreaterThan(height("village-winding-house") + 6);
  expect(villageMap.boxes.find((b) => b.id === "village-square-tricolour")?.architecture?.feature).toBe("tricolour");
});
it("puts Mons and its belfry on the western skyline, with no trenches in 1914", () => {
  const { boxes, lines } = backdropScenery(villageMap);
  const belfry = boxes.filter((b) => Math.hypot(b.x - monsBelfry.x, b.z - monsBelfry.z) < 6);
  expect(Math.max(...belfry.map((b) => b.y + b.h)) - Math.min(...belfry.map((b) => b.y))).toBeGreaterThan(60);
  expect(boxes.every((b) => b.x < -villageMap.width / 2 || b.x > villageMap.width / 2 || Math.abs(b.z) > villageMap.depth / 2)).toBe(true);
  expect(lines).toHaveLength(0);
});
