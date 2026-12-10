# The bot brain

The bots are being rebuilt as a chain of command over a shared picture, one layer at a time, behind `BotSettings.brain` (`"legacy"` by default, `"hive"` for the new layers). This page says what has landed and how to look at it. How the bots are measured is in [BOT_SCORECARD.md](BOT_SCORECARD.md).

## What runs today

| Layer | File | State |
| --- | --- | --- |
| Scheduler and work count | `src/bot-scheduler.ts` | On for every bot. One place for the id stagger of periodic jobs, the every-other-tick thinking of big battles, and a count of each tick's bot work in units that are the same on every machine. |
| Shared picture | `src/hive-picture.ts` | Built for `brain: "hive"` only. Read by nothing yet, so a seeded round is identical with it on or off. |
| Commander, section leaders, soldier scoring, morale | | Not built. `"hive"` bots still decide by the legacy cascade in `src/simulation.ts`. |

## The shared picture

Each side keeps one picture that all its soldiers report into:

- **Beliefs.** Where each enemy was last seen, heard or shot from, when, and by whom. Only what a soldier of the side could know: its own sighting, a sound in earshot, the direction a wound came from. A sighting counts in full for 3 s, fades, and is dropped at 20 s. A kill ends the belief.
- **Tactical map.** A 4 m grid of the play area with the side's own strength and the enemy's believed strength in each cell. An enemy not seen for a while is spread wider, since it may have moved.
- **Front.** The field is cut into 12 m lanes across the line between the two spawns. Each lane has the side's strength, the enemy's believed strength, and how far forward the side holds.

Nothing in it names a map. Fort Vaux and the Zeppelin have several floors and the picture is flat, so they stay on the legacy brain until it learns floors.

Each side's map is redrawn once a second, the two sides half a second apart, and the cost is counted with the rest of the bots' work.

## Looking at it

```
npm run picture -- <map> [seconds] [seed] [teamSize]
```

plays a seeded all-bot battle with the hive brain and prints each side's map (letters for its own ground, digits for the enemy's believed ground), how many living enemies it knows of and how far its beliefs are from the truth, the lanes, and the bot work count.
