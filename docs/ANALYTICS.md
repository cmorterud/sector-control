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
