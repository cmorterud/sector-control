// The service record on paper: the briefing's record card and The War
// strip, and the entry written under a finished battle.
import { fronts, frontRibbon, insigniaFor, nextRank, rankFor, rankNames, rankTitle, ribbons, unlocks, type BattleResult, type Entry, type ServiceRecord } from "./career";
import type { FactionId } from "./loadouts";
import { campaignChapters, campaignLink } from "./the-war";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const number = (n: number) => n.toLocaleString("en-GB");
const chapterLabel = (c: { title: string; date: string }) => escape(c.date.startsWith(c.title) ? c.date : `${c.title}, ${c.date}`);
const resultMark: Record<BattleResult, string> = { victory: "Victory", defeat: "Defeat", draw: "Draw" };

interface RibbonView { id: string; name: string; how: string; stripes: string[]; bar?: boolean; leaves?: number }
export function ribbonViews(record: ServiceRecord): RibbonView[] {
  const views: RibbonView[] = [];
  for (const r of ribbons) if (record.ribbons.includes(r.id)) views.push({ ...r, leaves: r.id === "mention" ? record.mentions : undefined });
  for (const f of fronts) if (record.ribbons.includes(frontRibbon(f.map)))
    views.push({ id: frontRibbon(f.map), name: f.name, how: record.bars.includes(f.map) ? "Fought there, with a bar for a victory." : "Fought there. Win there for a bar.", stripes: f.stripes, bar: record.bars.includes(f.map) });
  return views;
}
function ribbon(v: RibbonView) {
  const stops = v.stripes.map((c, i, a) => `${c} ${(i / a.length * 100).toFixed(1)}% ${((i + 1) / a.length * 100).toFixed(1)}%`).join(", ");
  const title = `${v.name}${v.leaves && v.leaves > 1 ? ` (${v.leaves} mentions)` : ""}. ${v.how}`;
  return `<i class="ribbon${v.bar ? " with-bar" : ""}${v.leaves ? " with-leaf" : ""}" style="background:linear-gradient(90deg, ${stops})" title="${escape(title)}" aria-label="${escape(title)}"></i>`;
}
export const ribbonBar = (record: ServiceRecord) => {
  const views = ribbonViews(record);
  return views.length ? `<div class="ribbon-bar" role="list" aria-label="Ribbons">${views.map(ribbon).join("")}</div>` : "";
};

/** The War, chapter by chapter, with where this browser's war stands. */
export function warStrip(record: ServiceRecord) {
  const at = record.campaign.chapter;
  return `<ol class="war-strip">${campaignChapters.map((c, i) => {
    const done = record.campaign.results[i];
    return `<li class="${done ?? (i === at ? "next" : "ahead")}" title="${escape(`${c.title} · ${c.date}${done ? " · " + resultMark[done] : ""}`)}"><b>${c.year}</b><span>${escape(c.title)}</span><small>${done ? resultMark[done] : i === at ? "Next" : ""}</small></li>`;
  }).join("")}</ol>`;
}

/** Under a gold Training run, the first time: the badge it unlocks. */
export function courseGoldHTML() {
  const u = unlocks.find((x) => x.id === "crossedRifles")!;
  return `<p class="course-gold" role="status"><b>Now worn: ${escape(u.name)}</b> · ${escape(u.how)}</p>`;
}

/** The briefing's service record card. */
export function recordCard(record: ServiceRecord, faction: FactionId, firstPerson: boolean) {
  const rank = rankFor(record.merit), next = nextRank(record.merit), insignia = insigniaFor(record);
  const link = campaignLink(record.campaign.chapter, firstPerson), chapter = campaignChapters[record.campaign.chapter];
  const worn = unlocks.map((u) => {
    const have = insignia[u.id];
    const label = have && u.id !== "crossedRifles" ? `${u.name} · ${have}` : u.name;
    return `<li class="${have ? "worn" : "locked"}" title="${escape(u.how)}">${escape(label)}</li>`;
  }).join("");
  return `<section class="service-record" aria-label="Service record">
    <div class="record-head"><small>SERVICE RECORD</small><strong>${escape(rankNames[rank])}</strong><span>${escape(rankTitle(rank, faction))} on this front · ${number(record.merit)} merit</span></div>
    ${next ? `<div class="merit-bar" title="${number(next.need)} merit to ${next.name}"><i style="width:${Math.round(next.progress * 100)}%"></i></div><small class="merit-next">${number(next.need)} merit to ${escape(next.name)}</small>` : `<small class="merit-next">Highest rank on the field</small>`}
    <p class="record-tally">${record.battles ? `${record.battles} ${record.battles === 1 ? "battle" : "battles"} · ${record.victories} won · ${record.kills} kills · ${record.captures} captures${record.mentions ? ` · ${record.mentions} ${record.mentions === 1 ? "mention" : "mentions"} in despatches` : ""}` : "No battles yet. Fight one to open your record."}</p>
    ${ribbonBar(record)}
    <ul class="insignia" aria-label="Insignia">${worn}</ul>
    <div class="the-war"><small>THE WAR · 1915–1918</small>${warStrip(record)}
    ${link && chapter ? `<a class="war-continue" href="${link}">${record.campaign.chapter ? "Continue" : "Begin"} The War: ${chapterLabel(chapter)} <span aria-hidden="true">→</span></a>` : `<p class="war-done">The War is over. ${record.campaign.completed > 1 ? `Fought through ${record.campaign.completed} times.` : ""}</p>`}
    ${record.campaign.results.length ? `<button type="button" class="secondary war-restart" id="war-restart">Start The War again</button>` : ""}</div>
  </section>`;
}

/** Ahead of a chapter's briefing: how the last battle went, and today's order. */
export function chapterBrief(record: ServiceRecord, index: number) {
  const c = campaignChapters[index], previous = campaignChapters[index - 1], last = record.campaign.results[index - 1];
  return `<div class="war-chapter"><small>THE WAR · CHAPTER ${index + 1} OF ${campaignChapters.length} · ${escape(c.date.toUpperCase())}</small><strong>${escape(c.title)}</strong>${previous && last ? `<p class="war-since"><b>Since ${escape(previous.title)}:</b> ${escape(previous.after[last])}</p>` : ""}<p>${escape(c.intro)}</p></div>`;
}

/** Under a finished battle: what it added to the record. */
export function entryReport(entry: Entry, faction: FactionId, firstPerson: boolean, honour?: string) {
  const r = entry.record, lines: string[] = [];
  if (entry.promotedTo !== undefined) lines.push(`<li class="promotion"><b>Promoted ${escape(rankNames[entry.promotedTo])}</b> (${escape(rankTitle(entry.promotedTo, faction))})</li>`);
  if (entry.mentioned) lines.push(`<li><b>Mentioned in despatches</b> for leading your side</li>`);
  const views = ribbonViews(r);
  for (const id of entry.newRibbons) {
    const v = views.find((x) => x.id === id);
    if (v && id !== "mention") lines.push(`<li>${ribbon(v)} <b>${escape(v.name)}</b></li>`);
  }
  if (entry.bar) { const v = views.find((x) => x.id === frontRibbon(entry.bar!)); if (v) lines.push(`<li>${ribbon(v)} Bar to <b>${escape(v.name)}</b> for the victory</li>`); }
  for (const id of entry.newUnlocks) { const u = unlocks.find((x) => x.id === id)!; lines.push(`<li><b>Now worn: ${escape(u.name)}</b></li>`); }
  const next = nextRank(r.merit);
  let war = "";
  if (entry.chapter) {
    const c = campaignChapters[entry.chapter.index], link = campaignLink(r.campaign.chapter, firstPerson), following = campaignChapters[r.campaign.chapter];
    war = entry.chapter.finished
      ? `<div class="war-after"><small>THE WAR · ARMISTICE</small><p>${escape(c.after[entry.chapter.result])}</p><p>${warStrip(r)}</p><p><b>The War is over.</b> ${r.campaign.results.filter((x) => x === "victory").length} of ${campaignChapters.length} battles won.</p></div>`
      : `<div class="war-after"><small>THE WAR · CHAPTER ${entry.chapter.index + 1} · ${escape(resultMark[entry.chapter.result].toUpperCase())}</small><p>${escape(c.after[entry.chapter.result])}</p>${link && following ? `<a class="war-continue" href="${link}">Next: ${chapterLabel(following)} <span aria-hidden="true">→</span></a>` : ""}</div>`;
  }
  return `<section class="service-entry" aria-label="Service record entry">${war}<small>SERVICE RECORD · +${number(entry.merit)} MERIT</small>${honour ? `<p class="service-honour"><b>${escape(honour)}</b></p>` : ""}${lines.length ? `<ul>${lines.join("")}</ul>` : ""}<p>${escape(rankNames[rankFor(r.merit)])} · ${number(r.merit)} merit${next ? ` · ${number(next.need)} to ${escape(next.name)}` : ""}</p></section>`;
}
