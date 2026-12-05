// Entry point. Checks for a keyboard-and-mouse device before loading the game,
// so phones see a short notice instead of loading a battle they cannot play.
import "./style.css";
import { countVisit } from "./analytics";
import { showBuildVersion } from "./build-version";
import { needsDesktopNotice, readInputSupport, showDeviceGate } from "./device-gate";

showBuildVersion();
countVisit();

const params = new URLSearchParams(location.search);
const ready = needsDesktopNotice(readInputSupport(), params)
  ? showDeviceGate(document.querySelector<HTMLElement>("#ui")!, import.meta.env.BASE_URL)
  : Promise.resolve();
// The game's code takes a moment to start (it lays out every battlefield),
// and the page cannot run scripts meanwhile. Show a loading card first: its
// bar is a compositor animation, so it keeps moving while the code starts.
// main replaces it with the briefing.
function showLoading(ui: HTMLElement) {
  if (ui.childElementCount) return;
  ui.innerHTML = '<div class="boot-loading" role="status"><b>SECTOR CONTROL</b><span>Loading battlefield…</span><i aria-hidden="true"></i></div>';
}
void ready.then(() => {
  showLoading(document.querySelector<HTMLElement>("#ui")!);
  return import("./main");
});
