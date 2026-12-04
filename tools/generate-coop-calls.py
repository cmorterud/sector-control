"""Optional asset authoring for the two wordless co-op calls.

Writes public/audio/voices/{hold-line,on-me}-{0,1}.wav, one take per player
seat. Everything is synthesized here from a seeded source, with no speech
engine, recording or service: the salute is a short chest grunt and the
regroup call is a two-note finger whistle. Needs only Python 3 and NumPy.
Normal builds and CI use the checked-in WAV files and never run this script.

    python3 tools/generate-coop-calls.py
"""
from pathlib import Path
import wave

import numpy as np

SR = 22050
OUT = Path(__file__).resolve().parents[1] / "public/audio/voices"


def resonator(x, freq, bandwidth):
    """Two-pole resonator (a single formant), unity gain at its peak."""
    r = np.exp(-np.pi * bandwidth / SR)
    a1, a2 = -2 * r * np.cos(2 * np.pi * freq / SR), r * r
    g = 1 - r
    y = np.zeros_like(x)
    y1 = y2 = 0.0
    for i, v in enumerate(x):
        y0 = g * v - a1 * y1 - a2 * y2
        y[i], y2, y1 = y0, y1, y0
    return y


def one_pole(x, cutoff, high=False):
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.zeros_like(x)
    prev = 0.0
    for i, v in enumerate(x):
        prev = (1 - a) * v + a * prev
        y[i] = prev
    return x - y if high else y


def envelope(n, attack, hold, release):
    t = np.arange(n) / SR
    env = np.minimum(1, t / attack)
    tail = np.clip((t - attack - hold) / release, 0, None)
    return env * np.exp(-4 * tail ** 1.4)


def grunt(f0, formants, seed):
    """A clipped, effortful "hhuh!": breath onset, then a voiced vowel that drops in pitch."""
    rng = np.random.default_rng(seed)
    n = int(SR * 0.36)
    t = np.arange(n) / SR
    # Pitch: a quick rise into the push, then falling away; small jitter.
    pitch = f0 * (1 + 0.10 * np.exp(-((t - 0.05) / 0.03) ** 2) - 0.22 * np.clip((t - 0.06) / 0.25, 0, 1))
    pitch *= 1 + 0.012 * rng.standard_normal(n).cumsum() / np.sqrt(np.arange(1, n + 1))
    phase = np.cumsum(pitch) / SR
    # Glottal pulse train: a sharp closing edge rich in harmonics.
    frac = phase % 1
    glottal = np.where(frac < 0.6, np.sin(np.pi * frac / 0.6) ** 2, 0) - 0.35
    glottal = np.diff(glottal, prepend=glottal[0]) * 40
    voiced = envelope(n, 0.035, 0.07, 0.16) * np.clip((t - 0.018) / 0.02, 0, 1)
    breath = rng.standard_normal(n) * (0.5 * envelope(n, 0.006, 0.02, 0.05) + 0.07 * voiced)
    source = glottal * voiced * (1 + 0.04 * rng.standard_normal(n)) + breath
    tract = sum(gain * resonator(source, f, bw) for f, bw, gain in formants)
    out = one_pole(tract, 110, high=True)
    # A little chest saturation for strain.
    out = np.tanh(2.2 * out / np.max(np.abs(out)))
    return out


def whistle(low, high, seed):
    """A two-note finger whistle: a short low note, then a rising, held top note."""
    rng = np.random.default_rng(seed)
    n = int(SR * 0.52)
    t = np.arange(n) / SR
    glide = np.clip((t - 0.11) / 0.06, 0, 1)
    glide = glide * glide * (3 - 2 * glide)
    freq = low + (high - low) * glide
    freq *= 1 + 0.03 * np.exp(-t / 0.02)            # bends in from sharp on the attack
    freq *= 1 - 0.035 * np.clip((t - 0.40) / 0.12, 0, 1)  # sags as the breath runs out
    freq *= 1 + 0.004 * np.sin(2 * np.pi * 6.2 * t + rng.uniform(0, 6))
    phase = 2 * np.pi * np.cumsum(freq) / SR
    tone = np.sin(phase) + 0.12 * np.sin(2 * phase + 0.4)
    # A dip in level at the note change, as the lips re-shape.
    level = envelope(n, 0.012, 0.36, 0.09) * (1 - 0.45 * np.exp(-((t - 0.12) / 0.018) ** 2))
    level *= 0.75 + 0.25 * np.clip(t / 0.15, 0, 1)
    air = resonator(rng.standard_normal(n), high * 0.98, 900) * 2.5
    out = (tone + 0.35 * air) * level
    return out


def write(name, signal):
    peak = np.max(np.abs(signal))
    pcm = (signal / peak * 0.5 * 32767).astype("<i2")  # -6 dBFS, like the other bundled cues
    fade = min(len(pcm), int(SR * 0.012))
    pcm[-fade:] = (pcm[-fade:] * np.linspace(1, 0, fade)).astype("<i2")
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


OUT.mkdir(parents=True, exist_ok=True)
# Seat 0 a lighter voice, seat 1 a deeper, larger one; vowel roughly "uh".
write("hold-line-0", grunt(148, [(620, 90, 1.0), (1180, 120, 0.5), (2450, 180, 0.22), (3300, 260, 0.1)], 1))
write("hold-line-1", grunt(104, [(560, 90, 1.0), (1060, 120, 0.55), (2300, 180, 0.2), (3100, 260, 0.08)], 2))
write("on-me-0", whistle(1900, 2850, 3))
write("on-me-1", whistle(1550, 2350, 4))
