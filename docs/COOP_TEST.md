# Fort Vaux co-op prototype

Install the locked dependencies with `npm ci`. Start the frontend and the local Worker in separate terminals.

```sh
npm run dev -- --strictPort
npm run dev:coop
```

Open [the local Fort Vaux room](http://127.0.0.1:5173/?coop=fort-test) in a desktop browser. Click **Copy invite link** on the briefing screen to share the same room with your teammate. If the browser blocks clipboard access, the link appears selected for manual copying. Pick a kit in each browser and click **Join test match**. The first client waits at the briefing. Once both select Join, the Worker starts a 6v6 match with two human allies. Click the battlefield to capture the mouse. The teammate marker shows direction and distance to your partner. Press **H** to lower your weapon and raise a fist for “Hold the line!” Your teammate sees the gesture and a pulse on their marker for you. Moving stays available during the 0.7-second salute. Your partner can press **H** to answer. You can rebind the salute in Controls.

Escape opens a local menu while the match continues. A connection drop clears that player's input immediately. The seat stays reserved for 30 seconds while the match continues, and the browser automatically tries to rejoin. You can also reload the same tab and click **Join test match** within that window. **Leave test room** ends the round immediately. After 30 seconds without a return the round also ends.

Both players can hear the salute on the fist raise as a short wordless grunt.
Each seat has a distinct voice. Your partner's call comes from their position, softens behind cover and
fades out between 24 and 32 metres. The text and marker still show the salute
and its answer when you are out of earshot.

Press **J** to call “On me!” with a two-note finger whistle, higher for the
first seat and lower for the second. Your partner gets a green diamond and distance
to the spot where you called for eight seconds. It pulses once and stays there if you move. With your hands free, your
soldier beckons. Weapon actions take priority and the call still goes through.
Each player can place a new marker every five seconds. Rebind **On me** in
Controls.

After a completed round, the scoreboard stays open. Each player can choose a new kit and click **Ready for rematch** or cancel their ready state. Both players have one minute to be ready together. The next round uses the same invite and player seats with a fresh battlefield and score. A reconnect during the rematch lobby restores the previous result and ready selection.

For the Fort Vaux immersion check, start at the Barracks and follow the signs to the Cistern through the Service Passage via the West Stores. Listen for the short passage reflections to blend into longer reflections and water drips at the Cistern. From the Barracks, you can also follow the Sunken Yard signs south and cross to the East Casemate. The Yard has open-air wind and dry reports. Try the routes with audio muted to check that the signs and painted Cistern markers are enough to navigate.

For a short playback test, start the Worker with `npm run dev:coop -- --var COOP_TEST_SECONDS:75`. Normal rounds last eight minutes. On loopback, append `&coopReview=1` for browser automation that needs to exercise keyboard and mouse input without pointer lock. This also exposes the read-only `window.sectorCoopReview()` state in the two browsers.

The Worker owns the bots, damage, scores, world geometry, and match clock. Browser snapshots arrive every two simulation ticks. Each browser reconciles acknowledged input against its own soldier and interpolates the other soldiers. It draws one snapshot gap plus the measured jitter behind the newest snapshot (at most 250 ms), so an uneven connection moves soldiers steadily instead of freezing and jumping. When a lag spike delivers inputs in a bunch, the Worker folds the oldest together, keeping presses like fire and reload, so the delay doesn't linger. The top-right indicator shows both players' latency (input sent to input confirmed), with a warning when either connection degrades. `npm run test:coop-browser` plays the guest over a simulated 45 ms each-way link with up to 70 ms jitter. Set `NO_LAG=1` for a clean link, or `COOP_SCREENSHOTS=<dir>` to save both screens. Fort Vaux cover updates include cumulative damage so the browser can rebuild current collision after skipping an update.

Each snapshot includes a shared roster with the state needed for rendering and the scoreboard. The Worker adds the receiving player's own inventory, HUD details, and prediction state. The next snapshot is sufficient to catch up after a missed update.

A socket has five seconds to send a valid join before it is closed. Connected players can send up to 45 inputs per second on a sustained basis, with a short allowance for bursts. The normal client sends 30 inputs per second.

## Live playtest on the production site

The `coop-worker` job of **Build, test, render and publish** (`ci.yml`) publishes `worker/coop.ts` to Cloudflare on main, from the same commit and only after that commit's site is live and has passed its live check. The Worker and the game bundle share a protocol version, so they always ship together, site first. The job does nothing until the Cloudflare secrets below exist. The free Workers plan is enough, because Durable Objects with SQLite storage are included in it.

One-time setup:

1. Sign up at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) and open **Workers & Pages** once, so the account gets a `<subdomain>.workers.dev` address.
2. Create an API token under **My Profile → API Tokens → Create Token** from the **Edit Cloudflare Workers** template, limited to your account.
3. Copy the **Account ID** from the Workers & Pages overview.
4. In the repository, under **Settings → Secrets and variables → Actions**, add the secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `COOP_TEST_ROOM`. The room is a random string of at least 24 letters, digits, `-` or `_`, for example the output of `openssl rand -hex 16`.
5. Merge to main, or use **Run workflow** (optionally with Deploy now) on main. The `coop-worker` job's log prints the Worker URL, `https://sector-control-coop.<subdomain>.workers.dev`.
6. The production build in `ci.yml` points the game at `https://sector-control-coop.codymorterud.workers.dev`. If the Worker lives elsewhere, set the Actions **variable** `VITE_COOP_URL` to its URL and rerun **Build, test, render and publish** on main. PR builds never connect.

Invite a tester with `https://codymorterud.com/sector-control/?coop=<COOP_TEST_ROOM>`, or click **Copy invite link** on the briefing. The Worker only accepts that one room, and only from the `https://codymorterud.com` origin. If the site moves, set the Actions variable `COOP_ORIGIN` to the new origin, with no path, and rerun the Worker deploy. To change the room, update the secret and rerun the deploy.


Run `npm run check:coop` to type-check the Worker, and `npm test -- src/coop src/coop-simulation.test.ts` for room and simulation tests.

Run `npm run build` followed by `npm run test:coop-browser` to run the automated playtest against a local Worker and the production build. Set `CHROME_PATH` if Chrome is installed somewhere other than `/usr/bin/google-chrome`. The playtest starts its own servers on ports 4173 and 8787 and also runs on pull requests.
