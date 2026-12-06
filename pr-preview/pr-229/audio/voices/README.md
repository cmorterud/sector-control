# Co-op calls

Four wordless clips, one take per player seat for each co-op signal:

- `hold-line-0.wav`, `hold-line-1.wav`: the “Hold the line!” salute, a short chest grunt on the fist raise.
- `on-me-0.wav`, `on-me-1.wav`: the “On me!” regroup call, a two-note finger whistle.

Seat 0 has the lighter voice and higher whistle, seat 1 the deeper voice and lower whistle. The clips are mono 22.05 kHz 16-bit PCM WAV, synthesized locally from seeded sources with no speech engine, microphone recording or speech service. The game serves them as ordinary assets through its spatial audio mix.

Optional regeneration (Python 3 and NumPy):

```sh
python3 tools/generate-coop-calls.py
```

Normal builds and CI use the checked-in WAV files and do not run that script.
