# Fort Vaux co-op prototype

Install the locked dependencies with `npm ci`. Start the frontend and the local Worker in separate terminals.

```sh
npm run dev -- --strictPort
npm run dev:coop
```

Open [the local Fort Vaux room](http://127.0.0.1:5173/?coop=fort-test) in two desktop browsers or browser profiles. Pick a kit in each and click **Join test match**. The first client waits at the briefing. Once both select Join, the Worker starts a 6v6 match with two human allies. Click the battlefield to capture the mouse. Escape opens a local menu while the match continues. Closing one browser ends the prototype round for both players.

For a short playback test, start the Worker with `npm run dev:coop -- --var COOP_TEST_SECONDS:75`. Normal rounds last eight minutes. On loopback, append `&coopReview=1` for browser automation that needs to exercise keyboard and mouse input without pointer lock. This also exposes the read-only `window.sectorCoopReview()` state in the two browsers.

The Worker owns the bots, damage, scores, world geometry, and match clock. Browser snapshots arrive every two simulation ticks. Each browser reconciles acknowledged input against its own soldier and interpolates the other soldiers. Fort Vaux cover updates include cumulative damage so the browser can rebuild current collision after skipping an update.

A socket has five seconds to send a valid join before it is closed. Connected players can send up to 45 inputs per second on a sustained basis, with a short allowance for bursts. The normal client sends 30 inputs per second.

A future live test needs a Cloudflare account. Use a dedicated Worker endpoint with `COOP_ORIGIN` set to the exact test frontend origin and a random `COOP_TEST_ROOM` secret of at least 24 URL-safe characters. Build the test frontend with `VITE_COOP_URL` pointing to that Worker. The room code is for the invited testers. Configure it in Cloudflare and share it directly. Local testing needs neither Cloudflare sign-in nor a paid plan.

For GitHub Pages, set `VITE_COOP_URL` as a repository Actions variable with the deployed Worker's HTTPS URL, then run the production Pages build. The build reads this public URL from the variable, and PR previews leave it unset.

Run `npm run check:coop` to type-check the Worker, and `npm test -- src/coop src/coop-simulation.test.ts` for room and simulation tests.
