# Play counts

The public site counts visits and battles with [GoatCounter](https://www.goatcounter.com):
no cookies, no stored identifiers, no consent banner needed. The code is in `src/analytics.ts`.

## What is counted

| Count | When |
| --- | --- |
| page view of `/sector-control/` | each page load, with the referring site |
| `match/<map>/<mode>` | a battle deployed from the briefing (every deploy, including "Deploy again") |
| `finish/<map>/<mode>/<result>` | a battle played to the end (victory, defeat or draw) |
| `training/<lesson>` | a training lesson, once per visit |
| `coop/join` | a co-op room joined |

GoatCounter lists the events under Pages, marked as events.

## Turning it on

1. Sign up at <https://www.goatcounter.com/signup> (free for non-commercial sites). The site code you pick becomes `<code>.goatcounter.com`.
2. In GitHub, open the repository's Settings, then Secrets and variables, Actions, Variables, and add a repository variable `VITE_GOATCOUNTER_CODE` set to that code (just the code, not the URL).
3. Re-run the latest main build, or merge anything. The next production deploy starts counting.

## What never counts

Builds without the variable (local dev and PR previews), `localhost`, automated browsers (`navigator.webdriver`, so CI render reviews), and the review URLs (`?autoplay`, `?demo`, `?playtest`, `?renderReview`, `?coopReview`, `?perf`).

## War Office tally

The landing briefing shows a running tally of the whole war across every
player: shells landed, rounds fired, soldiers fallen, wounded carried back and
positions taken (bots count too). It is separate from GoatCounter and holds no
personal data: only five numbers.

- `src/war-tally.ts` counts simulation events. A battle sends what it counted
  about once a minute and at the end, as a `text/plain` POST (no CORS
  preflight) to `/war-office` on the co-op Worker.
- Only the live site reports: the same rules as play counts above (no
  localhost, PR previews, automated browsers, or autoplay/demo/playtest/
  renderReview/coopReview/perf URLs), and never Training. Co-op battles are
  reported by the co-op room on the Worker, not by its guests.
- `worker/war-office.ts` is one SQLite Durable Object (`WAR_OFFICE`). It refuses
  batches over the per-minute caps in `batchCaps`, more than 6 batches a minute
  from one address, and more than 600 a minute overall. GETs are served from a
  30-second copy in each Worker isolate.
- No new secrets: it deploys with the co-op Worker (migration `v3`).
- To reset or correct the tally, edit the `totals` row of the `WarOffice`
  object in the Cloudflare dashboard (Durable Objects, Data Studio).
- If the War Office can't be reached (offline, DNS, blocked by an ad
  blocker, timeout after 8 s, error status, unreadable reply), the board stays
  hidden or keeps its last figures, reports are dropped, and the client waits
  30 s, then 1, 2, 4… up to 30 minutes before trying again. The wait is kept
  in `sessionStorage`, so reloading doesn't retry at once. Nothing throws into
  the game; tests in `src/war-office-offline.test.ts`.
