// "The War": the battlefields fought in date order, August 1915 to March
// 1918, on the Allied side. Your service record (src/career.ts) carries from
// chapter to chapter; how each battle went is written into the next briefing.
// Every chapter plays the map's own mode. Win or lose, the war goes on.

export interface Chapter {
  map: string;
  year: number;
  title: string;
  date: string;
  // The order of the day, ahead of the map's own briefing.
  intro: string;
  // How this battle went, opening the next briefing (or the Armistice).
  after: { victory: string; defeat: string; draw: string };
}

export const campaignChapters: readonly Chapter[] = [
  {
    map: "gallipoli", year: 1915, title: "The August Offensive", date: "Anzac, 6–10 August 1915",
    intro: "Three months after the landing, the Anzac line still clings to the edge of the ridge. Tonight the August offensive tries to break out to the heights of Sari Bair.",
    after: {
      victory: "Your battalion took the ridge and held it. Elsewhere the August offensive stalled, and in December the peninsula was evacuated without a man lost. The divisions sailed for France.",
      defeat: "The August offensive broke on the ridge, as it did in 1915. In December the peninsula was evacuated without a man lost, and the divisions sailed for France.",
      draw: "Neither side held the ridge for long. In December the peninsula was evacuated without a man lost, and the divisions sailed for France.",
    },
  },
  {
    map: "fort-vaux", year: 1916, title: "The Fort", date: "Fort Vaux, June 1916",
    intro: "Verdun. German storm troops are on the roof of Fort Vaux and in its galleries. Commandant Raynal's garrison holds the barracks and the cistern below.",
    after: {
      victory: "The garrison held the cistern. The German push turned south-west, toward Fleury and Fort Souville.",
      defeat: "Fort Vaux fell, as it did on 7 June 1916, when its garrison ran out of water. The German push turned toward Fleury and Fort Souville.",
      draw: "The fort's galleries changed hands all week. The German push turned toward Fleury and Fort Souville.",
    },
  },
  {
    map: "verdun", year: 1916, title: "Fleury", date: "Fleury, 23 June 1916",
    intro: "Phosgene shells fall on the French batteries all night. At dawn the Alpenkorps comes through the stripped woods toward Fleury, the last village before Fort Souville.",
    after: {
      victory: "Fleury and Thiaumont held. Eight days later the Somme offensive drew the German guns away from Verdun.",
      defeat: "Fleury fell, as it did on 23 June 1916, but the line before Fort Souville held. Eight days later the Somme offensive began.",
      draw: "Fleury changed hands sixteen times that summer, and this day settled nothing. Eight days later the Somme offensive began.",
    },
  },
  {
    map: "night-raid", year: 1917, title: "The Raid", date: "Ypres salient, August 1917",
    intro: "A year on, in the Ypres salient. Before the next attack the brigade wants prisoners and the layout of the German posts: a raid, after dark.",
    after: {
      victory: "The raid came back with prisoners and a map of the German posts. Zero hour was fixed for 16 August.",
      defeat: "The raid came back empty-handed, and the German posts were still unknown. Zero hour was fixed for 16 August regardless.",
      draw: "The raiders came back with little to show. Zero hour was fixed for 16 August.",
    },
  },
  {
    map: "trenches", year: 1917, title: "Frezenberg", date: "Frezenberg, 16 August 1917",
    intro: "Zero hour. The Irish battalions go over the top across the flooded Hanebeek toward the farm pillboxes at Beck House and Borry Farm.",
    after: {
      victory: "The battalions held their ground beyond the Hanebeek. The offensive ground on through the mud to Passchendaele in November.",
      defeat: "As on 16 August 1917, the attack broke down at the pillboxes. The offensive ground on through the mud to Passchendaele in November.",
      draw: "Both sides dug in where they lay. The offensive ground on through the mud to Passchendaele in November.",
    },
  },
  {
    map: "spring-offensive", year: 1918, title: "The Kaiser's Battle", date: "St Quentin, 21 March 1918",
    intro: "Russia is out of the war and the German divisions from the east have arrived. At 04:40 the heaviest bombardment of the war falls on the British line, and the infantry follow in the fog.",
    after: {
      victory: "The battle zone held. In 1918 it did not, but the German offensive spent itself by July, and the Hundred Days brought the Armistice on 11 November 1918.",
      defeat: "As on 21 March 1918, the line broke in the fog. The offensive spent itself by July, and the Hundred Days brought the Armistice on 11 November 1918.",
      draw: "The fog lifted on a line that bent but held. The offensive spent itself by July, and the Hundred Days brought the Armistice on 11 November 1918.",
    },
  },
];
export const campaignYears = [...new Set(campaignChapters.map((c) => c.year))];

/** The chapter a ?campaign link plays: only the next chapter in this browser's war. */
export function campaignChapterFor(params: URLSearchParams, mapId: string, next: number): number | undefined {
  if (!params.has("campaign") || params.has("mode") || params.has("coop")) return undefined;
  return campaignChapters[next]?.map === mapId ? next : undefined;
}

export function campaignLink(next: number, firstPerson: boolean) {
  const chapter = campaignChapters[next];
  if (!chapter) return undefined;
  return `?${new URLSearchParams({ map: chapter.map, campaign: "1", view: firstPerson ? "first" : "third" })}`;
}
