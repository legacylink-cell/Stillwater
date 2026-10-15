"""One-off generator for the app's loopable ambient sounds (rain, ocean, lullaby).
Run: python3 /app/scripts/gen_ambient.py  -> writes /app/frontend/assets/sounds/*.mp3
Fully synthesized, so there are no licensing concerns.
"""
import os
import numpy as np
import lameenc

SR = 22050
OUT = "/app/frontend/assets/sounds"
rng = np.random.default_rng(7)


def one_pole_lowpass(x, a):
    # y[n] = y[n-1] + a*(x[n]-y[n-1]) implemented via cumulative trick in chunks
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += a * (x[i] - acc)
        y[i] = acc
    return y


def make_loop(sig, xfade_sec=2.0):
    """Crossfade the tail into the head so the file loops seamlessly."""
    n = int(xfade_sec * SR)
    head, body, tail = sig[:n], sig[n:-n], sig[-n:]
    t = np.linspace(0, 1, n)
    mixed = tail * np.cos(t * np.pi / 2) + head * np.sin(t * np.pi / 2)
    return np.concatenate([body, mixed])


def normalize(x, peak=0.6):
    return x / (np.max(np.abs(x)) + 1e-9) * peak


def save(name, x):
    pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes()
    enc = lameenc.Encoder()
    enc.set_bit_rate(64)
    enc.set_in_sample_rate(SR)
    enc.set_channels(1)
    enc.set_quality(2)
    data = enc.encode(pcm) + enc.flush()
    with open(os.path.join(OUT, f"{name}.mp3"), "wb") as f:
        f.write(data)
    print(name, len(data) // 1024, "KB")


def rain(sec=26):
    n = sec * SR
    noise = rng.standard_normal(n)
    bed = one_pole_lowpass(noise, 0.25) * 0.8 + one_pole_lowpass(noise, 0.06) * 1.2
    drops = np.zeros(n)
    for _ in range(sec * 30):
        p = rng.integers(0, n - 2000)
        L = rng.integers(200, 900)
        env = np.exp(-np.linspace(0, 8, L))
        drops[p:p + L] += rng.standard_normal(L) * env * rng.uniform(0.05, 0.3)
    drops = drops - one_pole_lowpass(drops, 0.3)  # keep it crisp
    return normalize(make_loop(bed + drops * 0.6), 0.5)


def ocean(sec=26, wave_period=6.5):
    n = sec * SR
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    brown = one_pole_lowpass(noise, 0.02)
    hiss = one_pole_lowpass(noise, 0.15) - one_pole_lowpass(noise, 0.02)
    # 4 waves across the loop; envelope periodic so loop stays smooth
    periods = sec / round(sec / wave_period)
    swell = (0.5 - 0.5 * np.cos(2 * np.pi * t / periods)) ** 1.6
    sig = brown * (0.35 + 0.65 * swell) * 3 + hiss * swell ** 2 * 1.4
    return normalize(make_loop(sig), 0.5)


def lullaby():
    # Brahms' Lullaby (public domain), music-box timbre, slow and soft.
    beat = 0.62
    C = {"D4": 293.66, "E4": 329.63, "F4": 349.23, "G4": 392.0, "A4": 440.0, "B4": 493.88, "C5": 523.25, "D5": 587.33, "E5": 659.25}
    mel = [
        ("E4", .5), ("E4", .5), ("G4", 2), ("E4", .5), ("E4", .5), ("G4", 2),
        ("E4", .5), ("G4", .5), ("C5", 1), ("B4", 1.5), ("A4", .5), ("A4", 1), ("G4", 1),
        ("D4", .5), ("E4", .5), ("F4", 1), ("D4", 1), ("D4", .5), ("E4", .5), ("F4", 2),
        ("D4", .5), ("F4", .5), ("B4", .5), ("A4", .5), ("G4", 1), ("B4", 1), ("C5", 3),
    ]
    total = sum(d for _, d in mel) * beat + 3.0
    n = int(total * SR)
    out = np.zeros(n)
    pos = 0.0
    for note, d in mel:
        f = C[note]
        L = int(min(3.5, d * beat + 1.8) * SR)
        tt = np.arange(L) / SR
        env = np.exp(-tt * 1.6) * (1 - np.exp(-tt * 200))
        tone = np.sin(2 * np.pi * f * tt) + 0.25 * np.sin(2 * np.pi * 2 * f * tt) + 0.08 * np.sin(2 * np.pi * 3.01 * f * tt)
        s = int(pos * SR)
        e = min(n, s + L)
        out[s:e] += (tone * env)[: e - s]
        pos += d * beat
    # soft warm pad (C major drone) underneath
    t = np.arange(n) / SR
    pad = sum(np.sin(2 * np.pi * f * t) for f in (130.81, 196.0, 261.63)) * 0.06
    pad *= 0.6 + 0.4 * np.sin(2 * np.pi * t / total)
    sig = out * 0.5 + pad
    # gentle fade at the ends so the loop restarts softly
    fade = int(1.2 * SR)
    sig[:fade] *= np.linspace(0.3, 1, fade)
    sig[-fade:] *= np.linspace(1, 0, fade)
    return normalize(sig, 0.45)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    save("rain", rain())
    save("ocean", ocean())
    save("lullaby", lullaby())
