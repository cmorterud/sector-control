import { describe, expect, it } from "vitest";
import { careerStorageKey, clearOpenBattle, enterBattle, openBattleKey, saveOpenBattle, settleOpenBattle, freshRecord, insigniaFor, loadRecord, nextRank, rankFor, rankTitle, restartCampaign, saveRecord, type BattleReport } from "./career";
import { chapterBrief, entryReport, recordCard } from "./career-ui";
import { insigniaParts } from "./career-insignia";
import { battlefields } from "./battlefields";
import { soldierIdentity } from "./soldier-record";
import { campaignChapterFor, campaignChapters, campaignLink } from "./the-war";
import { setting } from "./soldier-record";

const memory = () => { const data = new Map<string, string>(); return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } }; };
const battle = (b: Partial<BattleReport> = {}): BattleReport => ({ map: "verdun", result: "defeat", kills: 2, assists: 1, captures: 0, deaths: 3, points: 275, topOfSide: false, wounded: false, ...b });

describe("service record", () => {
  it("starts fresh, survives damaged or blocked storage and round-trips", () => {
    const store = memory();
    expect(loadRecord(store).battles).toBe(0);
    store.setItem(careerStorageKey, "{not json");
    expect(loadRecord(store).merit).toBe(0);
    store.setItem(careerStorageKey, JSON.stringify({ merit: -5, kills: "x", ribbons: ["a", 3, "a"], campaign: { results: ["victory", "nope", "defeat"] } }));
    const odd = loadRecord(store);
    expect(odd.merit).toBe(0); expect(odd.kills).toBe(0); expect(odd.ribbons).toEqual(["a"]);
    expect(odd.campaign).toMatchObject({ chapter: 2, results: ["victory", "defeat"] });
    const blocked = { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } };
    expect(loadRecord(blocked).battles).toBe(0);
    expect(() => saveRecord(freshRecord(), blocked)).not.toThrow();
    const entry = enterBattle(loadRecord(store), battle({ result: "victory", kills: 4 }));
    saveRecord(entry.record, store);
    expect(loadRecord(store)).toMatchObject({ battles: 1, victories: 1, kills: odd.kills + 4 });
  });

  it("writes a battle left early in as \"left\" with its points only", () => {
    const store = { ...memory(), removeItem(k: string) { this.data.delete(k); } };
    const open = { map: "verdun", kills: 3, assists: 0, captures: 1, deaths: 2, points: 600, wounded: true, seconds: 240 };
    saveOpenBattle(open, store);
    const r = settleOpenBattle(freshRecord(), store);
    expect(r).toMatchObject({ battles: 1, merit: 600, kills: 3, captures: 1, deaths: 2, wounds: 1, victories: 0 });
    expect(r.log[0]).toMatchObject({ map: "verdun", result: "left", merit: 600 });
    expect(r.ribbons).not.toContain("first-action");
    expect(r.ribbons).toContain("front:verdun");
    expect(store.data.has(openBattleKey)).toBe(false);
    // Settling twice adds nothing; a glance at the field adds nothing.
    expect(settleOpenBattle(r, store)).toBe(r);
    saveOpenBattle({ ...open, kills: 0, captures: 0, points: 0, seconds: 20 }, store);
    expect(settleOpenBattle(r, store)).toBe(r);
    saveOpenBattle(open, store); clearOpenBattle(store);
    expect(settleOpenBattle(r, store)).toBe(r);
    // A left battle never advances The War.
    const war = enterBattle(freshRecord(), battle({ map: campaignChapters[0].map, result: "left", chapter: 0 }));
    expect(war.chapter).toBeUndefined(); expect(war.record.campaign.chapter).toBe(0);
    store.setItem(openBattleKey, "{bad");
    expect(settleOpenBattle(r, store)).toBe(r);
  });

  it("promotes from Private to Sergeant and titles each army's ranks", () => {
    expect([0, 1999, 2000, 6000, 15000, 99999].map(rankFor)).toEqual([0, 0, 1, 2, 3, 3]);
    expect(nextRank(1000)).toMatchObject({ name: "Lance Corporal", need: 1000, progress: 0.5 });
    expect(nextRank(15000)).toBeUndefined();
    expect(rankTitle(3, "french")).toBe("Sergent");
    expect(rankTitle(2, "german")).toBe("Unteroffizier");
    expect(rankTitle(1, "ottoman")).toBe("Onbaşı");
    let r = freshRecord(), promoted: number[] = [];
    for (let i = 0; i < 12; i++) {
      const e = enterBattle(r, battle({ result: "victory", points: 1000, topOfSide: true }));
      if (e.promotedTo !== undefined) promoted.push(e.promotedTo);
      r = e.record;
    }
    expect(promoted).toEqual([1, 2, 3]);
    // The deploy slip wears the career rank instead of a random one, and the same man otherwise.
    const map = { id: "verdun", name: "Verdun" };
    const drawn = soldierIdentity(map, "blue", 7, 0), sergeant = soldierIdentity(map, "blue", 7, 0, 3), recruit = soldierIdentity(map, "blue", 7, 0, 0);
    expect(sergeant.rank).toBe("Sergent");
    expect(recruit.rank).toBe("Chasseur");
    expect(sergeant.name).toBe(drawn.name);
  });

  it("awards merit, mentions, ribbons, front ribbons with bars and wound stripes", () => {
    const first = enterBattle(freshRecord(), battle({ wounded: true }));
    expect(first.merit).toBe(275 + 200);
    expect(first.newRibbons).toEqual(expect.arrayContaining(["first-action", "front:verdun"]));
    expect(first.record.wounds).toBe(1);
    expect(first.newUnlocks).toEqual(["woundStripes"]);
    const great = enterBattle(first.record, battle({ result: "victory", kills: 12, captures: 3, deaths: 0, points: 2200, topOfSide: true }));
    expect(great.mentioned).toBe(true);
    expect(great.merit).toBe(2200 + 200 + 600 + 400);
    expect(great.newRibbons).toEqual(expect.arrayContaining(["mention", "marksman", "storming-party", "charmed-life"]));
    expect(great.newRibbons).not.toContain("front:verdun");
    expect(great.bar).toBe("verdun");
    expect(great.promotedTo).toBe(1);
    // No mention for top of the side in a defeat, and training never wins a front ribbon.
    const lost = enterBattle(great.record, battle({ map: "training", topOfSide: true }));
    expect(lost.mentioned).toBe(false);
    expect(lost.record.ribbons.some((r) => r === "front:training")).toBe(false);
    let r = lost.record;
    for (let i = 0; i < 30; i++) r = enterBattle(r, battle({ wounded: true })).record;
    expect(r.ribbons).toContain("old-sweat");
    expect(insigniaFor(r).woundStripes).toBe(5);
    expect(r.log.length).toBe(12);
  });

  it("every front ribbon and campaign chapter names a real battlefield", () => {
    const ids = battlefields.map((b) => b.id);
    for (const c of campaignChapters) expect(ids).toContain(c.map);
    expect(campaignChapters.map((c) => c.year)).toEqual([...campaignChapters.map((c) => c.year)].sort());
    // Each chapter's date agrees with the soldier record's setting for that map.
    for (const c of campaignChapters) expect(c.date).toContain(String(c.year));
    for (const c of campaignChapters) expect(setting({ id: c.map, name: "" }).date ?? "").toContain(String(c.year));
  });
});

describe("The War", () => {
  it("plays only the next chapter, in the map's own mode", () => {
    const q = (s: string) => new URLSearchParams(s);
    expect(campaignChapterFor(q("?map=gallipoli&campaign=1"), "gallipoli", 0)).toBe(0);
    expect(campaignChapterFor(q("?map=verdun&campaign=1"), "verdun", 0)).toBeUndefined();
    expect(campaignChapterFor(q("?map=gallipoli&campaign=1&mode=domination"), "gallipoli", 0)).toBeUndefined();
    expect(campaignChapterFor(q("?map=gallipoli"), "gallipoli", 0)).toBeUndefined();
    expect(campaignChapterFor(q("?map=spring-offensive&campaign=1"), "spring-offensive", campaignChapters.length)).toBeUndefined();
    expect(campaignLink(1, true)).toBe("?map=fort-vaux&campaign=1&view=first");
    expect(campaignLink(campaignChapters.length, true)).toBeUndefined();
  });

  it("advances win or lose, writes the result into the next briefing and ends at the Armistice", () => {
    let r = freshRecord();
    const results = ["defeat", "victory", "draw", "victory", "defeat", "victory"] as const;
    const finishes: boolean[] = [];
    campaignChapters.forEach((c, i) => {
      // A battle on the wrong map or chapter leaves the war where it is.
      expect(enterBattle(r, battle({ map: "village", chapter: i })).chapter).toBeUndefined();
      const e = enterBattle(r, battle({ map: c.map, result: results[i], chapter: i }));
      finishes.push(e.chapter!.finished);
      r = e.record;
      if (i + 1 < campaignChapters.length) {
        expect(chapterBrief(r, i + 1)).toContain(c.after[results[i]].replace(/'/g, "&#39;"));
        expect(entryReport(e, "british", true)).toContain(`?map=${campaignChapters[i + 1].map}&amp;campaign=1`.replace(/&amp;/, "&"));
      } else expect(entryReport(e, "british", true)).toContain("The War is over");
    });
    expect(finishes).toEqual([false, false, false, false, false, true]);
    expect(r.ribbons).toContain("the-war");
    expect(r.campaign.completed).toBe(1);
    expect(insigniaFor(r).serviceChevrons).toBe(4);
    expect(recordCard(r, "british", true)).toContain("The War is over");
    const again = restartCampaign(r);
    expect(again.campaign).toMatchObject({ chapter: 0, results: [], completed: 1 });
    expect(again.ribbons).toContain("the-war");
    expect(recordCard(again, "british", true)).toContain("Begin The War: The August Offensive");
  });

  it("earns a chevron only for a year fought through", () => {
    let r = freshRecord();
    r = enterBattle(r, battle({ map: "gallipoli", chapter: 0 })).record;
    expect(insigniaFor(r).serviceChevrons).toBe(1);
    r = enterBattle(r, battle({ map: "fort-vaux", chapter: 1 })).record;
    expect(insigniaFor(r).serviceChevrons).toBe(1);
    const e = enterBattle(r, battle({ map: "verdun", chapter: 2 }));
    expect(e.newUnlocks).toContain("serviceChevrons");
    expect(insigniaFor(e.record).serviceChevrons).toBe(2);
  });
});

describe("sleeve insignia", () => {
  it("wears chevrons and wound stripes on the visible left forearm", () => {
    const parts = insigniaParts({ woundStripes: 3, serviceChevrons: 2, crossedRifles: 0 });
    expect(parts.filter((p) => p.name === "wound stripe")).toHaveLength(3);
    expect(parts.filter((p) => p.name === "service chevron")).toHaveLength(4);
    // On the top of the sleeve, toward the camera, and clear of each other up the arm.
    for (const p of parts) expect(p.at[0]).toBeGreaterThan(0.04);
    expect(insigniaParts({ woundStripes: 0, serviceChevrons: 0, crossedRifles: 0 })).toEqual([]);
  });
  it("keeps the crossed rifles low enough to be seen, below any chevrons", () => {
    const parts = insigniaParts({ woundStripes: 2, serviceChevrons: 3, crossedRifles: 1 });
    const rifles = parts.filter((p) => p.name.startsWith("crossed rifles"));
    expect(rifles).toHaveLength(4);
    // The forearm leaves the screen about 15 cm up from the wrist.
    for (const p of rifles) expect(p.at[1] + p.size[1] / 2).toBeLessThan(0.15);
    const lowestChevron = Math.min(...parts.filter((p) => p.name === "service chevron").map((p) => p.at[1]));
    expect(lowestChevron).toBeGreaterThan(Math.max(...rifles.map((p) => p.at[1])) + 0.02);
    const lowestStripe = Math.min(...parts.filter((p) => p.name === "wound stripe").map((p) => p.at[1]));
    expect(lowestStripe).toBeGreaterThan(lowestChevron + 2 * 0.016);
  });
});

describe("course gold badge", () => {
  it("unlocks the crossed rifles once and keeps them across reloads", async () => {
    const { awardCourseGold } = await import("./career");
    const first = awardCourseGold(freshRecord());
    expect(first.unlocked).toBe(true);
    expect(insigniaFor(first.record).crossedRifles).toBe(1);
    expect(awardCourseGold(first.record).unlocked).toBe(false);
    const store = new Map<string, string>(), storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    saveRecord(first.record, storage);
    expect(loadRecord(storage).courseGold).toBe(true);
    expect(insigniaParts(insigniaFor(first.record)).filter((p) => p.name === "crossed rifles")).toHaveLength(2);
    expect(insigniaFor(freshRecord()).crossedRifles).toBe(0);
  });
});
