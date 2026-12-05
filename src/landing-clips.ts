// The landing briefing's reel: short scripted clips filmed in the game by
// tools/readme-media.mjs (the README's set pieces), so a first-time visitor
// sees what the game is before reading a word. Muted MP4s with a poster;
// they play one after another. With reduced motion or Save-Data the reel
// shows the poster and waits for a tap.
import { publicAsset } from "./public-assets";

export interface LandingClip { name: string; caption: string }
export const landingClips: readonly LandingClip[] = [
  { name: "gameplay", caption: "A British barrage walks onto the German line at Ypres" },
  { name: "spring", caption: "A German storm squad pushes west through the fog, March 1918" },
  { name: "collapse", caption: "Shellfire brings a village schoolhouse down in dust" },
  { name: "flares", caption: "Flares light the wire over no man's land after dark" },
  { name: "rain", caption: "Soldiers slog along a flooded trench at Ypres" },
];
export const clipSource = (clip: LandingClip) => publicAsset(`clips/${clip.name}.mp4`);
export const clipPoster = (clip: LandingClip) => publicAsset(`clips/${clip.name}.jpg`);

const escape = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export function clipReelHTML(clips: readonly LandingClip[] = landingClips) {
  const first = clips[0];
  return `<figure class="clip-reel" id="clip-reel" aria-label="Recorded in the game">
    <div class="clip-frame"><video muted playsinline preload="auto" poster="${clipPoster(first)}" src="${clipSource(first)}" aria-label="${escape(first.caption)}"></video>
    <button type="button" class="clip-play" hidden aria-label="Play the clips"><span aria-hidden="true">▶</span></button>
    <span class="clip-tag">RECORDED IN GAME</span></div>
    <figcaption><span class="clip-caption">${escape(first.caption)}</span><span class="clip-dots">${clips.map((c, i) => `<button type="button" data-clip="${i}" aria-label="${escape(c.caption)}"${i ? "" : ' aria-current="true"'}></button>`).join("")}</span></figcaption>
  </figure>`;
}

/** Starts the reel in `root`: plays each clip in turn, or waits for a tap when motion should be kept down. */
// Playback waits for `ready` (the battlefield build): decoding video while the
// map builds slows the load, most of all on a busy CPU. The poster shows meanwhile.
export function startClipReel(root: ParentNode, clips: readonly LandingClip[] = landingClips, ready: Promise<unknown> = Promise.resolve()) {
  const reel = root.querySelector<HTMLElement>("#clip-reel");
  const video = reel?.querySelector("video");
  if (!reel || !video) return;
  const play = reel.querySelector<HTMLButtonElement>(".clip-play")!;
  const caption = reel.querySelector<HTMLElement>(".clip-caption")!;
  const dots = Array.from(reel.querySelectorAll<HTMLButtonElement>("[data-clip]"));
  const still = matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  let index = 0;
  const show = (next: number, autoplay: boolean) => {
    index = (next + clips.length) % clips.length;
    const clip = clips[index];
    video.poster = clipPoster(clip); video.src = clipSource(clip);
    video.setAttribute("aria-label", clip.caption);
    caption.textContent = clip.caption;
    dots.forEach((dot, i) => dot.toggleAttribute("aria-current", i === index));
    if (autoplay) start();
  };
  const start = () => {
    play.hidden = true;
    video.play().catch(() => { play.hidden = false; });
  };
  video.addEventListener("ended", () => show(index + 1, true));
  // A clip that can't load moves on rather than leaving a black frame.
  video.addEventListener("error", () => { if (clips.length > 1) setTimeout(() => show(index + 1, !still && play.hidden), 1500); });
  play.onclick = start;
  for (const dot of dots) dot.onclick = () => show(Number(dot.dataset.clip), true);
  video.preload = "none";
  if (still) play.hidden = false;
  else void ready.then(() => { if (video.paused && !video.played.length) start(); });
}
