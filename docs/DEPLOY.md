# Production deploy runbook

Production is the **Production deploy** workflow (`.github/workflows/production.yml`), which runs the pipeline in `ci.yml` for every push to `main` and for Deploy now. See [CI_PIPELINE.md](CI_PIPELINE.md) for the jobs. This page lists the settings that live outside the repository: the one-time steps, and what to do when something drifts.

The Worker itself is configured in code: `worker/wrangler.jsonc` (name, Durable Objects and migrations, logs). Change it there, never in the Cloudflare dashboard, because each deploy overwrites dashboard edits.

## What production needs

The first job of every production run (**Check production settings**, in `build`) fails at once and names anything missing from this table.

| Name | Kind | Required | What it is |
|---|---|---|---|
| `CLOUDFLARE_API_TOKEN` | secret | yes | Cloudflare API token from the **Edit Cloudflare Workers** template, limited to this account. It lets `wrangler deploy` publish the Worker and set its secret. |
| `CLOUDFLARE_ACCOUNT_ID` | secret | yes | The Account ID shown on the Cloudflare **Workers & Pages** overview. |
| `COOP_TEST_ROOM` | secret | yes | The private co-op room code: at least 24 letters, digits, `-` or `_` (for example `openssl rand -hex 16`). The Worker accepts this room for players `<room>-ci` for the pipeline's live co-op test and `<room>-profile` for the co-op profiling workflow. Changing it invalidates old invite links. |
| `VITE_COOP_URL` | variable | no | The Worker's URL. Defaults to `https://sector-control-coop.codymorterud.workers.dev`. Set it only if the Worker moves (another account or a custom domain). |
| `VITE_GOATCOUNTER_CODE` | variable | no | GoatCounter code for play counts ([ANALYTICS.md](ANALYTICS.md)). Without it the site counts nothing. |
| `COOP_ORIGIN` | variable | no | The browser origins the Worker accepts, comma-separated (scheme and host, no path). Defaults to `https://bellummagnum.com,https://codymorterud.com`. Set it if the site moves. |

Secrets and variables live under the repository's **Settings → Secrets and variables → Actions**. PR builds never receive any of them: PR runs leave every `VITE_` value empty and deploy nothing.

## One-time setup

1. **Cloudflare account.** Sign up at dash.cloudflare.com and open **Workers & Pages** once, so the account gets its `<subdomain>.workers.dev` address (here `codymorterud.workers.dev`). The free Workers plan is enough: Durable Objects with SQLite storage are included.
2. **API token.** Go to **My Profile → API Tokens → Create Token**, choose the **Edit Cloudflare Workers** template, limit **Account Resources** to this account and **Zone Resources** to none or all zones, and create the token. Save it as the `CLOUDFLARE_API_TOKEN` secret. When the token expires or is rolled, replace the secret and re-run production.
3. **Account ID.** Save it as the `CLOUDFLARE_ACCOUNT_ID` secret.
4. **Room.** Generate the room code and save it as the `COOP_TEST_ROOM` secret. Each deploy also stores it as a Worker secret.
5. **GitHub Pages.** Under **Settings → Pages**, set the source to **GitHub Actions**, with the custom domain `bellummagnum.com` (DNS at Cloudflare: the four GitHub Pages `A` and `AAAA` records on the apex, `www` as a `CNAME` to `cmorterud.github.io`, proxy off). The site is served at `https://bellummagnum.com/`.
6. **Releases.** Under **Settings → General → Releases**, release immutability is on. The pipeline creates and publishes each release in one call and never reuses a tag name, so it needs nothing else.
7. Merge to `main` or run **Production deploy** on `main`. The run publishes the site, deploys the Worker from the same commit, plays both live tests and stamps a `vYYYY.MM.DD.N` release.

## Recovering

- **"This client has a different game version. Refresh both tabs."** The live site and the Worker come from different commits. Normally each production run deploys the Worker right after it publishes the site, so this clears with the next run. To fix it now, open **Actions → Production deploy → Run workflow** on `main` and tick **Deploy now**, the confirmation box and, for speed, **skip the game tests**. Players then refresh their tabs.
- **A run says a setting is missing.** Add the named secret or variable (table above) and re-run the failed jobs.
- **The live co-op test fails but the solo test passes.** Read its log: a refusal message such as a game version mismatch or an unavailable room is printed in full, with the room code hidden. A wrong `COOP_ORIGIN` or `COOP_TEST_ROOM` shows up as the room being unavailable.
- **Stamp release fails.** The site and Worker are already live, so players are unaffected. The next production run stamps a release whose notes include this commit.
- **Rolling back.** Revert the bad commit on `main`. The production run for the revert publishes the site and deploys the matching Worker together.
