# Contributing to Sector Control

Use a feature branch and a pull request against `main`. Known collaborators can push their branches directly to this repository. Keep each PR focused on one gameplay, art or infrastructure change; describe what a player will notice and how to reproduce it.

## Local checks

Use Node.js 26 to match CI:

```sh
npm ci
npm run check -- --maxWorkers=1
npm run test:pages
npm run build
```

Run the game with `npm run dev`. Add regression coverage for gameplay or collision changes, and test the affected map. Useful launch parameters are listed in the README. Include before/after screenshots when changing models, lighting, terrain, buildings or the HUD.

## Playtest the PR

CI builds and runs three game-test shards in parallel. Coverage is measured separately on each push to main by the Test coverage workflow (it slows the bot battles too much to gate PRs); its summary links the line-by-line report and feeds the README badge. The map renders start when the build is ready, two maps per job (Verdun alone). A passing same-repository PR receives a playable Pages preview. Wait for `preview-ready` and the bot's **Play this PR** link; the comment identifies the exact head revision. If a later revision fails, the old preview may remain online, so do not assume the URL contains your newest changes.

Use that link to check movement and mantling, first/third person switching, aiming and firing, reloading, artillery, destruction, pause/resume, redeploy and map selection as relevant to the change. The automated screenshots use software rendering and do not establish real hardware performance or replace playing the controls yourself.

Push fixes to the same branch. A newer PR revision cancels its older CI run and updates the preview after passing. To run the full suite on a branch before opening a PR, use **Run workflow** in Actions. Closing or merging the PR removes the preview. Do not edit or push generated files on `pages-content`.

## Review and assets

The intended merge requirements are `pr-ready`, `preview-ready`, resolved conversations and owner approval. The repository owner must enable these in GitHub's protection settings; see [PR_PREVIEWS.md](docs/PR_PREVIEWS.md). Workflow and deployment changes require particular care because they control publication and permissions.

Keep deployment tokens out of PR builds, do not introduce `pull_request_target` jobs that run contributor code, and keep preview publishing restricted to reviewed same-repository branches. Never commit credentials, private playtest data or generated browser profiles.

For contributed models, textures, audio and other assets, record their source, author, license and any attribution requirements beside the assets. Confirm the owner is comfortable distributing them under this project's licensing before merging. Avoid unexplained binary replacements or large assets without a clear gameplay or visual benefit.

### One-line GPU profile

On a machine with Google Chrome and a real GPU, run:

```sh
npm run profile
```

It builds the game with PlayCanvas's profiler build into `dist-profile/`, opens a Chrome window on the GPU (fresh profile, nothing throttled), and plays Spring Offensive (64 a side), Verdun and Ypres at night hands-off for 60 seconds each from the Begin click. It writes `profiles/<date>-<os>/` and a zip of it: `summary.md` (FPS, frame-time percentiles, frames over 16.7/33 ms, worst stalls, GPU frame time from WebGL timer queries where Chrome offers them, draw calls, triangles, shadow draws, game and engine CPU stages, shader compiles, memory, map load time and long tasks, and a GPU-bound/CPU-bound verdict), `summary.json`, `system.json` (Chrome's GPU info), and per scenario `frames.csv`, `perf.json`, `load.json`, `end.jpg` and `trace.json.gz` (the opening 15 seconds; load it in DevTools > Performance). Leave the window in front and the machine plugged in while it runs (about four minutes).

Useful options: `--map verdun@50,gallipoli`, `--seconds 90`, `--trace 0`, `--quality medium`, `--size 1280x720`, `--uncapped` (vsync off, to see headroom past the display rate), `--compare profiles/<earlier run>` (before/after table), `--no-build`, `--rush` (click Begin before the briefing warm-up finishes; by default it waits, as a player reading the briefing would). `npm run profile -- --help` lists them all. `CHROME_PATH` picks another Chrome; `--headless` uses the software renderer and only tests the tool.

### Spring Offensive desktop baseline

On the same named desktop or laptop, use a hardware-accelerated browser at 1280×720 viewport, 100% zoom, and device pixel ratio 1. Record CPU, GPU, OS, browser version, display refresh rate and build SHA. Run plugged in, keep the tab in front, and use the same machine and settings for comparisons.

Open the production build with `?map=spring-offensive&teamSize=64&quality=medium&view=first&autoplay&playtest&video=0&clip=120`. Click **Begin operation** once ready. Autoplay gives the camera soldier the same bot controller on each run. Save **perf.json** at the end. Do one warm-up, then three measured runs. Compare the middle of the three values for each metric:

- `performance.startToFirstTickMs` measures deployment until the frame callback first observes a running simulation tick. It excludes downloading and briefing preparation.
- `performance.opening` summarizes frame intervals over the first 300 simulation ticks. Record median and p95 milliseconds.
- `performance.barrage` summarizes the first artillery impact frame and the next five simulation seconds. Record the first impact tick, sample count, median and p95. A null barrage means the run did not exercise the scenario. Repeat incomplete runs.

Keep the JSON alongside the machine details. Headless software renders exercise the workflow; use physical hardware for the comparison.
