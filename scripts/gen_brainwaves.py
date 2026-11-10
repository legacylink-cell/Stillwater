"""Generates Stillwater's brainwave tones and sleep-music beds (fully synthesized, no licensing).
Run: python3 /app/scripts/gen_brainwaves.py -> /app/frontend/assets/sounds/brainwaves/*.mp3 and pads.mp3 / piano.mp3

Tones loop seamlessly: every frequency is a multiple of 1/LOOP Hz, so the end lines up with the start.
Binaural beats: left ear carrier, right ear carrier + beat (needs headphones). A gentle amplitude pulse at the
beat rate is mixed in too so the rhythm is still felt on speakers.
"""
import os
import numpy as np
import lameenc

SR = 22050
LOOP = 30  # seconds
OUT = "/app/frontend/assets/sounds"
rng = np.random.default_rng(11)


def save(path, x, channels):
    pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    enc = lameenc.Encoder()
    enc.set_bit_rate(80 if channels == 2 else 64)
    enc.set_in_sample_rate(SR)
    enc.set_channels(channels)
    enc.set_quality(2)
    data = enc.encode(pcm.tobytes()) + enc.flush()
    with open(path, "wb") as f:
        f.write(data)
    print(os.path.basename(path), len(data) // 1024, "KB")


def binaural(carrier, beat):
    t = np.arange(LOOP * SR) / SR
    pulse = 0.85 + 0.15 * np.sin(2 * np.pi * beat * t)
    warm = lambda f: np.sin(2 * np.pi * f * t) + 0.18 * np.sin(2 * np.pi * f / 2 * t)
    left = warm(carrier) * pulse
    right = warm(carrier + beat) * pulse
    st = np.stack([left, right], axis=1)
    return st / np.max(np.abs(st)) * 0.45


def pure_tone(f):
    t = np.arange(LOOP * SR) / SR
    swell = 0.8 + 0.2 * np.sin(2 * np.pi * (3 / LOOP) * t)  # 3 slow swells per loop
    x = (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * f / 2 * t)) * swell
    x = x / np.max(np.abs(x)) * 0.35
    return np.stack([x, x], axis=1)


def make_loop(sig, xfade_sec=3.0):
    n = int(xfade_sec * SR)
    head, body, tail = sig[:n], sig[n:-n], sig[-n:]
    t = np.linspace(0, 1, n)
    return np.concatenate([body, tail * np.cos(t * np.pi / 2) + head * np.sin(t * np.pi / 2)])


def pads(sec=56):
    """Slow, warm drone: two chords breathing into each other, no melody."""
    n = sec * SR
    t = np.arange(n) / SR
    chords = [[110.0, 164.81, 220.0, 277.18], [98.0, 146.83, 196.0, 246.94]]  # A maj add, G maj add
    out = np.zeros(n)
    for ci, chord in enumerate(chords):
        env = 0.5 + 0.5 * np.cos(2 * np.pi * t / sec + ci * np.pi)  # crossfade between chords
        for f in chord:
            for det in (-0.6, 0.0, 0.7):  # gentle chorus
                out += env * np.sin(2 * np.pi * (f + det) * t + rng.uniform(0, 6.28)) * (0.6 if det else 1.0)
            out += env * 0.12 * np.sin(2 * np.pi * f * 2 * t)
    out *= 0.85 + 0.15 * np.sin(2 * np.pi * t / 7.0)
    out = make_loop(out)
    return out / np.max(np.abs(out)) * 0.5


def piano(sec=48):
    """Sparse, soft, piano-like notes from a pentatonic scale with long decays."""
    n = (sec + 3) * SR
    out = np.zeros(n)
    scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33]
    pos = 0.5
    while pos < sec:
        f = scale[rng.integers(0, len(scale))]
        L = int(5.5 * SR)
        s = int(pos * SR)
        tt = np.arange(L) / SR
        env = (1 - np.exp(-tt * 60)) * np.exp(-tt * 0.9)
        note = sum(a * np.sin(2 * np.pi * f * k * tt) * np.exp(-tt * k * 0.6) for k, a in ((1, 1), (2, 0.35), (3, 0.12), (4, 0.05)))
        seg = note * env * rng.uniform(0.6, 1.0)
        end = min(n, s + L)
        out[s:end] += seg[: end - s]
        if rng.random() < 0.35:  # soft low fifth underneath now and then
            low = f / 2
            seg2 = np.sin(2 * np.pi * low * tt) * env * 0.4
            out[s:end] += seg2[: end - s]
        pos += rng.uniform(2.2, 4.2)
    out = make_loop(out)
    return out / np.max(np.abs(out)) * 0.5


if __name__ == "__main__":
    bw = os.path.join(OUT, "brainwaves")
    os.makedirs(bw, exist_ok=True)
    for name, carrier, beat in [
        ("delta", 150, 2.0),
        ("theta", 180, 6.0),
        ("alpha", 200, 10.0),
        ("beta", 220, 16.0),
        ("gamma", 240, 40.0),
    ]:
        save(os.path.join(bw, f"{name}.mp3"), binaural(carrier, beat), 2)
    for f in (396, 432, 528):
        save(os.path.join(bw, f"hz{f}.mp3"), pure_tone(f), 2)
    save(os.path.join(OUT, "pads.mp3"), pads(), 1)
    save(os.path.join(OUT, "piano.mp3"), piano(), 1)
