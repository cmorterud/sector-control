"""Optional asset authoring; runtime serves ordinary local WAV files.
The original chatter requires macOS say and ffmpeg. Co-op lines use ffmpeg with libflite.
"""
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
LINES = {"incoming": "Incoming! Get down!", "grenade": "Grenade!", "smoke": "Smoke out!"}
VOICES = [("Daniel", 205), ("Eddy (English (UK))", 200)]
OUT = ROOT / "public/audio/voices"
OUT.mkdir(parents=True, exist_ok=True)

COOP_LINES = {"--salute": ("hold-line", "Hold the line!"), "--on-me": ("on-me", "On me!")}
if len(sys.argv) == 2 and sys.argv[1] in COOP_LINES:
    line, text = COOP_LINES[sys.argv[1]]
    processing = ",".join((
        "silenceremove=start_periods=1:start_duration=0.008:start_threshold=-40dB",
        "areverse",
        "silenceremove=start_periods=1:start_duration=0.015:start_threshold=-42dB",
        "areverse",
        "atempo=1.30",
        "highpass=f=128",
        "lowpass=f=4900",
        "acompressor=threshold=0.12:ratio=2.5:attack=4:release=38",
        "volume=4dB",
        "afade=t=in:d=0.006",
        "areverse",
        "afade=t=in:d=0.018",
        "areverse",
    ))
    for seat, voice in enumerate(("awb", "rms")):
        subprocess.run([
            "ffmpeg", "-y", "-v", "error", "-f", "lavfi",
            "-i", f"flite=text={text}:voice={voice}",
            "-af", processing, "-ar", "22050", "-ac", "1", "-c:a", "pcm_s16le",
            str(OUT / f"{line}-{seat}.wav"),
        ], check=True)
    sys.exit(0)

with tempfile.TemporaryDirectory(prefix="sector-voices-") as tmp:
    for line, text in LINES.items():
        for variant, (voice, rate) in enumerate(VOICES):
            raw = Path(tmp) / "speech.aiff"
            subprocess.run(["/usr/bin/say", "-v", voice, "-r", str(rate), "-o", str(raw), text], check=True)
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-af", "silenceremove=start_periods=1:start_duration=0.015:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_duration=0.03:start_threshold=-45dB,areverse,highpass=f=150,lowpass=f=4600,loudnorm=I=-18:TP=-2:LRA=7,afade=t=in:d=0.008", "-ar", "22050", "-ac", "1", "-c:a", "pcm_s16le", str(OUT / f"{line}-{variant}.wav")], check=True)
