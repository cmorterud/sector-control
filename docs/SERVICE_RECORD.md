# Service record and The War

One career per browser, kept in `localStorage` (`sector-control-career`). Nothing here changes a weapon, a hit or a rule: rank, ribbons and sleeve insignia are presentation only.

## What counts

A battle goes on the record when it ends (victory, defeat or draw), in single player or co-op. Co-op battles never advance The War. Training, `?demo`, `?autoplay` and `?playtest` runs are left out.

A battle you leave before the end (tab closed, another battlefield picked, page reloaded, redeployed) still counts once you fought for a minute or scored any points: the battle in progress is kept beside the record (`sector-control-career-open`, rewritten every 5 seconds and when the page closes) and written in as "left" on the next visit or deploy. It keeps its personal points, kills and captures, but earns no finishing or victory merit, no mention and no First action ribbon.

Merit for a battle is the scoreboard's personal points (100 per kill, 75 per assist, 300 per capture) plus 200 for finishing, 600 for a victory and 400 for a mention in despatches.

## Ranks

| Rank | Merit | British / ANZAC | French | Ottoman |
| --- | --- | --- | --- | --- |
| Private | 0 | Pte. | Soldat | Nefer |
| Lance Corporal | 2,000 | L/Cpl. | Soldat de 1re classe | Onbaşı |
| Corporal | 6,000 | Cpl. | Caporal | Çavuş |
| Sergeant | 15,000 | Sgt. | Sergent | Başçavuş |

The deploy slip and the operation order use the career rank in that army's own title. At Private a unit keeps its own word for a private soldier (Chasseur, Tpr., Matelot).

## Ribbons

- First action: finish a battle.
- Mentioned in despatches: lead your side's personal points in a victory. An oak leaf shows on the ribbon; the count is kept.
- Marksman: ten kills in one battle.
- Storming party: three captures in one battle.
- Charmed life: a whole battle without being killed, with at least three kills.
- Old sweat: twenty-five battles.
- The War 1915–1918: fight every chapter of The War.
- A ribbon for every front (each battlefield but training), with a gold bar once you win there.

## Sleeve insignia

Shown on your own left forearm in first person, the only sleeve the view shows:

- Gold wound stripes, one for each battle in which you were hit and lived through the hit (gas excepted), up to five.
- Blue overseas service chevrons, one for each year of The War fought through (1915 to 1918).

The British Army wore its chevrons on the right sleeve and wound stripes on the left; the French wore front chevrons on the left. Both sit on the left here so they can be seen.

## The War

`?map=<chapter map>&campaign=1` plays the next chapter, in the map's own mode. Any other link, a `mode=` link, or a map that isn't the next chapter plays a normal battle.

| # | Year | Chapter | Map |
| --- | --- | --- | --- |
| 1 | 1915 | The August Offensive | Gallipoli |
| 2 | 1916 | The Fort | Fort Vaux |
| 3 | 1916 | Fleury | Verdun |
| 4 | 1917 | The Raid | Ypres at night |
| 5 | 1917 | Frezenberg | Ypres |
| 6 | 1918 | The Kaiser's Battle | Spring Offensive |

Win, lose or draw, the war goes on. How each battle went opens the next chapter's briefing (and the Armistice note after the last). Start The War again from the briefing's record card; rank, ribbons and insignia stay.

Code: `src/career.ts` (record, ranks, ribbons), `src/the-war.ts` (chapters and copy), `src/career-ui.ts` (briefing card and battle entry), `src/career-insignia.ts` (sleeve parts).
