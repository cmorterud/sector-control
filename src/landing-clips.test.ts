import { readFileSync, statSync } from "node:fs";
import { expect, it } from "vitest";
import { clipReelHTML, landingClips } from "./landing-clips";

const file = (path: string) => new URL(`../${path}`, import.meta.url);

// The clips are filmed by tools/readme-media.mjs from the README's set pieces.
it("has a filmed clip, a poster and a set piece for every clip in the reel", () => {
  const pieces = readFileSync(file("tools/readme-set-pieces.mjs"), "utf8");
  for (const clip of landingClips) {
    expect(pieces, clip.name).toContain(`name:'${clip.name}'`);
    // Small enough to start on a phone connection: well under a megabyte each.
    expect(statSync(file(`public/clips/${clip.name}.mp4`)).size, clip.name).toBeLessThan(900_000);
    expect(statSync(file(`public/clips/${clip.name}.jpg`)).size, clip.name).toBeLessThan(120_000);
  }
});

it("starts muted and inline so phones play it without a tap", () => {
  const html = clipReelHTML();
  expect(html).toMatch(/<video muted playsinline/);
  expect(html).toContain("RECORDED IN GAME");
  expect(html.match(/data-clip=/g)).toHaveLength(landingClips.length);
});
