// Live co-op check: two headless Chrome players join the deployed site's test
// room through the deployed Cloudflare Worker and must see each other in the
// same round. It runs after both the Pages deploy and the Worker deploy, so a
// site and Worker on different game versions ("This client has a different
// game version") fail the pipeline instead of reaching players.
//
// The live site has no automation hooks (they exist on loopback only), so this
// drives the page the way a player does and reads only what is on screen.
//   REVIEW_BASE_URL  the published site, e.g. https://codymorterud.com/sector-control/
//   COOP_TEST_ROOM   the Worker's test room (a secret: never printed). The
//                    check plays in its sibling CI room, <room>-ci, so it
//                    never joins a round real players are in.
//   COOP_MAP         battlefield to join (default fort-vaux)
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { CDP } from "./cdp.mjs";

const base = process.env.REVIEW_BASE_URL;
const testRoom = process.env.COOP_TEST_ROOM ?? "";
const room = `${testRoom}-ci`;
const mapId = process.env.COOP_MAP ?? "fort-vaux";
const out = process.argv[2] ?? "playtest-artifacts/coop-live";
if (!base) throw Error("Set REVIEW_BASE_URL to the published site.");
if (testRoom.length < 24) throw Error("Set COOP_TEST_ROOM to the Worker's test room.");
const hide = text => String(text).split(testRoom).join("<room>");

const profile = await mkdtemp(join(tmpdir(), "sector-control-coop-live-"));
await mkdir(out, { recursive: true });
const url = new URL(base);
url.search = new URLSearchParams({ coop: room, map: mapId, quality: "low" }).toString();
const players = [];
const errors = [];
const briefingLoad = 90_000;

async function waitFor(label, check, timeout = 30_000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    for (const p of players) if (p.chrome.exitCode !== null) throw Error(`${p.name}'s Chrome exited while waiting for ${label}`);
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      if (!/context was destroyed|Cannot find context|Cannot find default execution context/.test(String(error))) throw error;
    }
    await delay(250);
  }
  throw Error("Timed out waiting for " + label);
}

async function open(name) {
  const userData = join(profile, name);
  const chrome = spawn(process.env.CHROME_PATH ?? "/usr/bin/google-chrome", [
    "--headless=new", `--user-data-dir=${userData}`, "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
    "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio", "--window-size=960,640",
    "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "about:blank",
  ], { stdio: ["ignore", "ignore", "ignore"] });
  const player = { name, chrome };
  players.push(player);
  const port = await waitFor(`${name}'s Chrome`, async () => {
    try { return (await readFile(join(userData, "DevToolsActivePort"), "utf8")).split("\n")[0]; }
    catch { return false; }
  });
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === "page");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const client = player.client = new CDP(socket);
  client.on("Runtime.exceptionThrown", ({ exceptionDetails }) =>
    errors.push(`${name}: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`));
  client.on("Runtime.consoleAPICalled", p => {
    if (p.type === "error" || p.type === "assert") errors.push(`${name}: ${p.args.map(a => a.value ?? a.description ?? "").join(" ")}`);
  });
  client.on("Network.responseReceived", p => {
    if (p.response.status >= 400 && !p.response.url.endsWith("/favicon.ico")) errors.push(`${name}: HTTP ${p.response.status}: ${p.response.url}`);
  });
  await client.send("Runtime.enable");
  await client.send("Network.enable");
  await client.send("Page.enable");
  await client.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await client.send("Page.navigate", { url: url.href });
  await waitFor(`${name}'s briefing`, () => client.evaluate("Boolean(document.querySelector('#primary:not(:disabled)'))"), briefingLoad);
  return client;
}

const status = client => client.evaluate("document.querySelector('#coop-status')?.textContent ?? ''");
const teammate = client => client.evaluate("document.querySelector('#coop-teammate:not([hidden])')?.textContent ?? ''");
// Anything the server refused with ends the wait at once, with its own words.
const refusal = /different game version|timed out|invalid|full|not accept|could not|unreachable|closed/i;
async function noRefusal(name, client) {
  const text = await status(client);
  if (refusal.test(text)) throw Error(`${name} was refused: "${hide(text)}"`);
  return text;
}

let passed = false;
try {
  const host = await open("Host");
  await host.evaluate("document.querySelector('#primary').click()");
  await waitFor("the host to hold a seat", async () => /Waiting/.test(await noRefusal("Host", host)), 30_000);
  const guest = await open("Guest");
  await guest.evaluate("document.querySelector('#primary').click()");
  await waitFor("both players to see their teammate in the round", async () => {
    await noRefusal("Host", host);
    await noRefusal("Guest", guest);
    return (await teammate(host)).includes("Teammate") && (await teammate(guest)).includes("Teammate");
  }, 60_000);
  if (errors.length) throw Error(`${errors.length} browser errors`);
  passed = true;
  console.log(`Live co-op passed on ${mapId}: both browsers joined the deployed Worker's room and saw each other.`);
} catch (error) {
  for (const { name, client } of players) if (client) {
    try {
      console.error(`${name}: status "${hide(await status(client))}"`);
      const { data } = await client.send("Page.captureScreenshot", { format: "png" });
      await writeFile(join(out, `${name.toLowerCase()}-failure.png`), Buffer.from(data, "base64"));
    } catch { /* diagnostics only */ }
  }
  for (const e of errors) console.error("  " + hide(e).slice(0, 500));
  console.error(hide(error?.stack ?? error));
  process.exitCode = 1;
} finally {
  // Leaving through the page frees the seats for real players straight away.
  for (const { client } of players) {
    try { await client.send("Page.navigate", { url: "about:blank" }); } catch { /* closing anyway */ }
  }
  await delay(500);
  for (const { client, chrome } of players) { try { client?.close(); } catch { /* */ } chrome.kill("SIGTERM"); }
  await writeFile(join(out, "report.json"), JSON.stringify({ map: mapId, passed, errors: errors.map(hide) }, null, 2));
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
