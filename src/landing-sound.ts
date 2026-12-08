// The landing page's soundscape: a front heard from a field behind the
// lines. Distant guns (single shots and rolls of drumfire), skylarks singing
// over it, and now and then an officer's whistle far off. All synthesized in
// the browser; no voices of any kind. Silent until the soldier turns it on
// with the sound toggle, or their first click on the page starts it (unless
// they turned it off before). While the live battle fills the screen the guns
// are nearer; scrolled down to read, they fall back and the larks carry it.

export type SoundscapeEvent =
  | { kind: "gun"; at: number; level: number; pan: number; size: number }
  | { kind: "lark"; at: number; level: number; pan: number; length: number; seed: number }
  | { kind: "whistle"; at: number; level: number; pan: number; blasts: number[] };

export type Rng = () => number;

/** Average seconds between events of each kind, near the front (hero in view) and back from it. */
export const soundscapeRates = {
  gun: { near: 4.2, far: 7 },
  lark: { near: 9, far: 5 },
  whistle: { near: 34, far: 55 },
} as const;

/** Picks the next events in order. Pure: the clock and dice come in. */
export class SoundscapeScheduler {
  private next: Record<"gun" | "lark" | "whistle", number>;
  private lastWhistle = -Infinity;
  constructor(private rng: Rng, start = 0) {
    // Something soon after it starts: a gun first, then a lark.
    this.next = { gun: start + 0.4 + rng() * 0.8, lark: start + 1.8 + rng() * 2, whistle: start + 12 + rng() * 14 };
  }
  private gap(mean: number) {
    // Exponential gaps feel like a real front; a floor keeps them from piling up.
    return Math.max(mean * 0.25, -Math.log(1 - this.rng() * 0.98) * mean);
  }
  /** Every event due before `until`. `near` is 1 with the battle on screen, 0 scrolled away. */
  take(until: number, near: number): SoundscapeEvent[] {
    const out: SoundscapeEvent[] = [];
    const mix = (k: keyof typeof soundscapeRates) => soundscapeRates[k].far + (soundscapeRates[k].near - soundscapeRates[k].far) * near;
    const r = this.rng;
    while (this.next.gun < until) {
      const at = this.next.gun;
      // A roll of drumfire now and then: shots close together from one sector.
      const roll = r() < 0.22 ? 3 + Math.floor(r() * 5) : 1;
      const pan = (r() * 2 - 1) * 0.85;
      let t = at;
      for (let i = 0; i < roll; i++) {
        out.push({ kind: "gun", at: t, level: (0.45 + r() * 0.55) * (0.55 + 0.45 * near), pan: Math.max(-1, Math.min(1, pan + (r() - 0.5) * 0.3)), size: r() });
        t += 0.18 + r() * 0.55;
      }
      this.next.gun = t + this.gap(mix("gun"));
    }
    while (this.next.lark < until) {
      const at = this.next.lark;
      out.push({ kind: "lark", at, level: (0.5 + r() * 0.5) * (0.6 + 0.4 * (1 - near)), pan: (r() * 2 - 1) * 0.7, length: 1.6 + r() * 2.6, seed: Math.floor(r() * 1e9) });
      this.next.lark = at + 2 + this.gap(mix("lark"));
    }
    while (this.next.whistle < until) {
      const at = Math.max(this.next.whistle, this.lastWhistle + 12);
      // One long blast, or a short and a long: the signal along a trench.
      const blasts = r() < 0.5 ? [0.9 + r() * 0.5] : [0.25 + r() * 0.1, 0.8 + r() * 0.4];
      out.push({ kind: "whistle", at, level: 0.6 + r() * 0.4, pan: (r() * 2 - 1) * 0.8, blasts });
      this.lastWhistle = at;
      this.next.whistle = at + 10 + this.gap(mix("whistle"));
    }
    return out.sort((a, b) => a.at - b.at);
  }
}

/** A skylark's phrase: fast notes, high and warbling. Pure, so it can be tested. */
export function larkNotes(seed: number, length: number) {
  let s = seed >>> 0 || 1;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const notes: { at: number; length: number; from: number; to: number; trill: number }[] = [];
  let t = 0, pitch = 3200 + r() * 1400;
  while (t < length) {
    const n = 0.03 + r() * 0.07;
    pitch = Math.max(2400, Math.min(6200, pitch + (r() - 0.5) * 1500));
    notes.push({ at: t, length: n, from: pitch, to: pitch + (r() - 0.45) * 1600, trill: r() < 0.3 ? 22 + r() * 18 : 0 });
    t += n + 0.008 + r() * (r() < 0.12 ? 0.22 : 0.035);
  }
  return notes;
}

const storageKey = "bellum-landing-sound";

/** The soldier's own choice, if they made one. */
export function soundChoice(): "on" | "off" | undefined {
  try {
    const v = localStorage.getItem(storageKey);
    return v === "on" || v === "off" ? v : undefined;
  } catch { return undefined; }
}
function remember(v: "on" | "off") {
  try { localStorage.setItem(storageKey, v); } catch { /* private mode */ }
}

const speaker = (on: boolean) =>
  `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>${on
    ? `<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`
    : `<path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`}</svg>`;

export class LandingSoundscape {
  private context?: AudioContext;
  private master?: GainNode;
  private far?: BiquadFilterNode;
  private hall?: ConvolverNode;
  private noise?: AudioBuffer;
  private bed?: GainNode;
  private scheduler?: SoundscapeScheduler;
  private timer = 0;
  private on = false;
  private near = 1;
  private level = 0.65;
  private buttons = new Set<HTMLButtonElement>();
  private left = false;

  /** Off for scripted runs; the toggle still works anywhere else. */
  constructor(private allowed = true) {
    document.addEventListener("visibilitychange", () => this.apply());
  }

  get playing() { return this.on; }

  /** A toggle for the page (hero corner, nav bar). */
  button(className: string) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `landing-sound ${className}`;
    b.addEventListener("click", (e) => { e.stopPropagation(); this.set(!this.on, true); });
    // A repainted menu leaves its old toggles behind.
    for (const old of this.buttons) if (!old.isConnected) this.buttons.delete(old);
    this.buttons.add(b);
    this.paint();
    return b;
  }

  /** Starts on the page's first click unless the soldier turned it off before. */
  listen(page: HTMLElement) {
    this.left = false;
    if (!this.allowed) return;
    if (soundChoice() === "on" && navigator.userActivation?.hasBeenActive) this.set(true, false);
    const first = (e: Event) => {
      // The toggle speaks for itself; Begin leaves the page at once.
      if ((e.target as Element | null)?.closest?.(".landing-sound, #primary")) return;
      page.removeEventListener("pointerdown", first, true);
      if (!this.left && soundChoice() !== "off") this.set(true, false);
    };
    page.addEventListener("pointerdown", first, true);
  }

  volume(level: number) {
    this.level = level;
    this.apply();
  }

  /** 1 with the live battle on screen, 0 once scrolled down to read. */
  scene(near: number) {
    this.near = near;
    if (!this.context || !this.far) return;
    const t = this.context.currentTime;
    this.far.frequency.setTargetAtTime(380 + 900 * near, t, 0.8);
  }

  /** The soldier deploys: fade out and let go of the speakers. */
  leave() {
    this.left = true;
    if (this.on) { this.on = false; this.apply(); }
    this.paint();
  }

  private set(on: boolean, chosen: boolean) {
    if (chosen) remember(on ? "on" : "off");
    this.on = on;
    if (on) this.build();
    this.apply();
    this.paint();
  }

  private paint() {
    for (const b of this.buttons) {
      b.setAttribute("aria-pressed", String(this.on));
      b.setAttribute("aria-label", this.on ? "Turn the front's sound off" : "Hear the front");
      b.innerHTML = `${speaker(this.on)}<span>${this.on ? "Sound on" : "Sound off"}</span>`;
    }
  }

  private apply() {
    const c = this.context;
    if (!c || !this.master) return;
    const audible = this.on && !document.hidden;
    const t = c.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(audible ? 0.9 * this.level : 0, t, audible ? 0.9 : 0.25);
    window.clearInterval(this.timer);
    if (audible) {
      void c.resume();
      this.scheduler ??= new SoundscapeScheduler(Math.random, c.currentTime);
      this.timer = window.setInterval(() => this.tick(), 250);
      this.tick();
    } else {
      // Let the fade finish, then stop the clock so nothing runs behind the match.
      window.setTimeout(() => { if (!this.on || document.hidden) void c.suspend(); }, 1500);
    }
  }

  private build() {
    if (this.context) return;
    const c = (this.context = new AudioContext());
    this.master = c.createGain();
    this.master.gain.value = 0;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.ratio.value = 8;
    this.master.connect(limiter).connect(c.destination);
    // Distance: the guns' highs soak into the ground before they reach you.
    this.far = c.createBiquadFilter();
    this.far.type = "lowpass";
    this.far.frequency.value = 380 + 900 * this.near;
    this.far.connect(this.master);
    // A long open-air tail: the rumble rolling along the valley.
    this.hall = c.createConvolver();
    const len = Math.floor(c.sampleRate * 3.6), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    this.hall.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.55;
    this.hall.connect(wet).connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    // Wind through grass: a soft, slowly breathing bed under everything.
    const bed = c.createBufferSource();
    bed.buffer = this.noise;
    bed.loop = true;
    bed.playbackRate.value = 0.6;
    const band = c.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 420;
    band.Q.value = 0.4;
    this.bed = c.createGain();
    this.bed.gain.value = 0.035;
    const breath = c.createOscillator(), depth = c.createGain();
    breath.frequency.value = 0.07;
    depth.gain.value = 0.018;
    breath.connect(depth).connect(this.bed.gain);
    bed.connect(band).connect(this.bed).connect(this.master);
    bed.start();
    breath.start();
  }

  private tick() {
    const c = this.context;
    if (!c || !this.scheduler || !this.on) return;
    // Look a second ahead; anything already late is dropped, not bunched.
    for (const e of this.scheduler.take(c.currentTime + 1, this.near)) {
      if (e.at < c.currentTime - 0.05) continue;
      if (e.kind === "gun") this.gun(e);
      else if (e.kind === "lark") this.lark(e);
      else this.whistle(e);
    }
  }

  private out(pan: number, wetness: number, dry: AudioNode) {
    const c = this.context!;
    const p = c.createStereoPanner();
    p.pan.value = pan;
    const send = c.createGain();
    send.gain.value = wetness;
    p.connect(dry);
    p.connect(send).connect(this.hall!);
    return p;
  }

  private gun(e: Extract<SoundscapeEvent, { kind: "gun" }>) {
    const c = this.context!, t = e.at;
    const out = this.out(e.pan, 0.9, this.far!);
    // The report: a burst of low noise with a long rolling tail.
    const src = c.createBufferSource();
    src.buffer = this.noise!;
    src.playbackRate.value = 0.35 + e.size * 0.25;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 160 + e.size * 140;
    const g = c.createGain();
    const peak = 0.55 * e.level;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012 + e.size * 0.02);
    g.gain.exponentialRampToValueAtTime(peak * 0.35, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6 + e.size * 1.4);
    src.connect(lp).connect(g).connect(out);
    src.start(t, Math.random() * 3);
    src.stop(t + 3.2);
    // The thump you feel more than hear.
    const thump = c.createOscillator(), tg = c.createGain();
    thump.frequency.setValueAtTime(58 - e.size * 16, t);
    thump.frequency.exponentialRampToValueAtTime(30, t + 0.7);
    tg.gain.setValueAtTime(0.0001, t);
    tg.gain.exponentialRampToValueAtTime(0.5 * e.level, t + 0.02);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    thump.connect(tg).connect(out);
    thump.start(t);
    thump.stop(t + 1);
  }

  private lark(e: Extract<SoundscapeEvent, { kind: "lark" }>) {
    const c = this.context!;
    const out = this.out(e.pan, 0.25, this.master!);
    for (const note of larkNotes(e.seed, e.length)) {
      const t = e.at + note.at;
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(note.from, t);
      o.frequency.linearRampToValueAtTime(note.to, t + note.length);
      if (note.trill) {
        const lfo = c.createOscillator(), depth = c.createGain();
        lfo.frequency.value = note.trill;
        depth.gain.value = 260;
        lfo.connect(depth).connect(o.frequency);
        lfo.start(t);
        lfo.stop(t + note.length + 0.02);
      }
      const peak = 0.028 * e.level;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.012, note.length / 3));
      g.gain.exponentialRampToValueAtTime(0.0001, t + note.length);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + note.length + 0.02);
    }
  }

  private whistle(e: Extract<SoundscapeEvent, { kind: "whistle" }>) {
    const c = this.context!;
    // Far off: mostly the field's echo, with the highs worn soft.
    const soft = c.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 3600;
    soft.connect(this.master!);
    const out = this.out(e.pan, 1.2, soft);
    let t = e.at;
    for (const length of e.blasts) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(2850, t);
      o.frequency.linearRampToValueAtTime(2950, t + length);
      // The pea rattling inside: a fast flutter of loudness and pitch.
      const pea = c.createOscillator(), depth = c.createGain(), pitch = c.createGain();
      pea.frequency.value = 34;
      depth.gain.value = 0.006 * e.level;
      pitch.gain.value = 70;
      pea.connect(depth).connect(g.gain);
      pea.connect(pitch).connect(o.frequency);
      const peak = 0.012 * e.level;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.03);
      g.gain.setValueAtTime(peak, t + length - 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t + length);
      o.connect(g).connect(out);
      for (const n of [o, pea]) { n.start(t); n.stop(t + length + 0.05); }
      t += length + 0.22;
    }
  }
}
