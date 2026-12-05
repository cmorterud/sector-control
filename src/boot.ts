// Entry point. Checks for a keyboard-and-mouse device before loading the game:
// phones get the briefing with a notice, and no battle is built behind it.
import "./style.css";
import { countVisit } from "./analytics";
import { showBuildVersion } from "./build-version";
import { needsDesktopNotice, readInputSupport, touchVisit } from "./device-gate";

showBuildVersion();
countVisit();

const params = new URLSearchParams(location.search);
touchVisit.notice = needsDesktopNotice(readInputSupport(), params);
const ready = Promise.resolve();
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
