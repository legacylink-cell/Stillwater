"""Realistic sleep-music beds made with ElevenLabs Music (run once; files are bundled in the app).
Usage: python3 gen_music_el.py [piano] [pads] -> /app/frontend/assets/sounds/<name>.mp3
"""
import os
import subprocess
import sys

import httpx
import lameenc
import numpy as np

OUT = "/app/frontend/assets/sounds"
SR = 44100
PROMPTS = {
    "lullaby": "Gentle music box and soft celesta lullaby for a child falling asleep, slow 3/4 waltz at 60 BPM, simple "
               "sweet melody that repeats softly, warm felt piano underneath, no drums, no vocals. Even volume, no ending.",
    "piano": "Solo acoustic grand piano, real felt piano recorded close in a quiet room, very slow and sparse, soft "
             "sustained chords and gentle single notes, lots of space, warm and tender, for falling asleep. 50 BPM, "
             "no drums, no strings, no guitar, no vocals, no synths. Even dynamics with no build-up and no ending.",
    "pads": "Warm ambient synth pads for sleep, slowly evolving soft drones with a gentle low hum, like floating in "
            "still water at night. No melody, no drums, no percussion, no vocals, no piano. Very calm, even volume, "
            "no build-up, no ending.",
}


def api_key():
    k = os.environ.get("ELEVENLABS_API_KEY")
    if k:
        return k
    pid = subprocess.check_output(["pgrep", "-f", "uvicorn server:app"]).split()[0].decode()
    env = open(f"/proc/{pid}/environ", "rb").read()
    return env.split(b"ELEVENLABS_API_KEY=")[1].split(b"\0")[0].decode()


SFX = {
    "rain": "Steady gentle rain falling on leaves and a roof at night, soft and even, no thunder, no wind gusts, no birds",
    "ocean": "Calm ocean waves rolling slowly onto a sandy beach at night, soft and rhythmic, no wind, no seagulls, no people",
}


def sfx(name):
    """Real-sounding nature loops via ElevenLabs Sound Effects (22 s max per call; two calls joined + looped)."""
    parts = []
    for _ in range(2):
        r = httpx.post("https://api.elevenlabs.io/v1/sound-generation", params={"output_format": f"pcm_{SR}"},
                       headers={"xi-api-key": api_key()},
                       json={"text": SFX[name], "duration_seconds": 22, "prompt_influence": 0.6}, timeout=300)
        r.raise_for_status()
        parts.append(np.frombuffer(r.content[: len(r.content) // 4 * 4], dtype=np.int16).astype(np.float32).reshape(-1, 2).mean(1))  # stereo -> mono
    n = int(3 * SR)
    t = np.linspace(0, 1, n)
    a, b = parts
    x = np.concatenate([a[:-n], a[-n:] * np.cos(t * np.pi / 2) + b[:n] * np.sin(t * np.pi / 2), b[n:]])
    return x


def make_loop(x, xfade_sec=6.0):
    n = int(xfade_sec * SR)
    head, body, tail = x[:n], x[n:-n], x[-n:]
    t = np.linspace(0, 1, n)
    return np.concatenate([body, tail * np.cos(t * np.pi / 2) + head * np.sin(t * np.pi / 2)])


def build(name):
    if name in SFX:
        return save(name, sfx(name), 3.0)
    r = httpx.post("https://api.elevenlabs.io/v1/music", params={"output_format": f"pcm_{SR}"},
                   headers={"xi-api-key": api_key()},
                   json={"prompt": PROMPTS[name], "music_length_ms": 90000, "force_instrumental": True}, timeout=300)
    r.raise_for_status()
    pcm = np.frombuffer(r.content[: len(r.content) // 4 * 4], dtype=np.int16).astype(np.float32).reshape(-1, 2).mean(1)
    save(name, pcm[int(2 * SR):], 6.0)  # skip any soft intro


def save(name, pcm, xfade):
    x = make_loop(pcm / (np.max(np.abs(pcm)) + 1e-9) * 0.6, xfade)
    enc = lameenc.Encoder()
    enc.set_bit_rate(96)
    enc.set_in_sample_rate(SR)
    enc.set_channels(1)
    enc.set_quality(2)
    data = enc.encode((x * 32767).astype(np.int16).tobytes()) + enc.flush()
    open(f"{OUT}/{name}.mp3", "wb").write(data)
    print(name, len(x) / SR, "s", len(data) // 1024, "KB")


if __name__ == "__main__":
    for n in sys.argv[1:] or [*PROMPTS, *SFX]:
        build(n)
