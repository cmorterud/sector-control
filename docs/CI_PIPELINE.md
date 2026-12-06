# CI pipeline

Everything runs in one workflow, **Build, test, render and publish** (`.github/workflows/ci.yml`). Each run shows the whole path as one graph.

| Job | Pull requests | Main and manual runs |
|---|---|---|
| `prior` | yes | Skips a main run a newer push supersedes. Finds an earlier run that passed the tests or the renders on this exact source tree, so this run skips them. |
| `build` | yes (no co-op server, no play counts; plays a local co-op round) | yes (production settings) |
| `tests` (3 shards) | yes | yes, unless reused |
| `render` (every map, `render-maps.yml`) | only with the `render-maps` label | yes, unless **Deploy now** |
| `pr-ready` (the required check) | build and tests (and renders with the label) | everything above |
| `publish` | — | Stages the build into `pages-content` and deploys GitHub Pages. |
| `live-check` (**Live site test (solo)**) | — | Hashes every published asset and plays Industrial on the live site, as soon as Pages has it. |
| `coop-worker` | — | Deploys the co-op Worker from the same commit as soon as the site is published (it does not wait for `live-check`, so site and Worker never drift apart). Skips until the Cloudflare secrets exist. |
| `live-coop` (**Live site test (co-op)**) | — | After both the site and the Worker are deployed, two browsers join the live test room (`COOP_TEST_ROOM`) and must see each other in the round. Fails on a "different game version". It uses the real room, so it can fail if two people are playing there at that moment. |
| `release` | — | Tags and releases `vYYYY.MM.DD.N` on the deployed commit once both live tests pass, with notes from the PRs merged since the last one. |

PRs deploy nothing: there are no PR previews. Play a PR locally (`npm run dev`) or trust its CI. Adding the `render-maps` label starts a run with the renders, and so does any push while the label is on. Any other label also starts a fresh run.

Runs are named for what they are: `PR #<n> · <title>`, `🚀 Production · <sha>`, `🚀 Deploy now · main` or `Manual run · <branch>`. A production run publishes whenever its commit is newer than what's live, even if main has moved on since, so a burst of merges still ships. It deploys nothing only when the live site already has this commit or a newer one, and its summary says so.

## Deploy now

To publish main right away, open **Actions → Build, test, render and publish → Run workflow** on `main`. Tick **Deploy now** and **I understand this deploys straight to production without the map render checks**. The renders are skipped and the tests still run. Also tick **With Deploy now, also skip the game tests** to build and deploy only. Without the confirmation box ticked, the run fails at once. Running a workflow needs write access to the repository.

## Reusing passed checks of the same source

When `pr-ready` passes in any run (PR, main or manual), it uploads `tested-tree-<tree SHA>` if the test shards ran and passed, and `rendered-tree-<tree SHA>` if every map render ran and passed. A later run whose commit has the same git tree (the squash merge of a PR last tested on the current main, a re-run, a label change, a Deploy now of an already-tested main) skips those jobs and links the run it reused in its summary. The build, publish, Worker deploy and both live site tests always run. Records last 14 days.

## Setup and safety

- Pages uses **GitHub Actions** as its source. The site is at `PAGES_SITE_URL` in `ci.yml` (`https://codymorterud.com/sector-control/`).
- Protect `main` with a ruleset that requires a PR and the `pr-ready` check.
- Deployment jobs run only for `main` in this repository and never for `pull_request`. Don't add `pull_request_target` triggers.
- Re-running only a failed `publish`, `live-check`, `coop-worker` or `release` job retries it with the same build.
- Don't edit `pages-content` by hand. Each publication rewrites it.
