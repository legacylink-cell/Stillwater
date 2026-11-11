"""Assemble App Preview videos (886x1920, 30fps, H.264 + AAC) from /tmp/clips frames.
Usage: python3 build_previews.py -> /app/store_assets/previews/*.mp4
"""
import json
import os
import subprocess
import tempfile

import imageio_ffmpeg
from PIL import Image

FF = imageio_ffmpeg.get_ffmpeg_exe()
CLIPS = "/tmp/clips"
OUT = "/app/store_assets/previews"
SND = "/app/frontend/assets/sounds"
W, H, FPS = 886, 1920, 30
VIDEOS = [  # name, clip folders, ambient bed
    ("1_personal_meditation", ["1a_meditation", "1b_meditation"], "ocean.mp3"),
    ("2_sounds_sleep", ["4_sounds"], "pads.mp3"),
    ("3_kids_calm_now", ["3_kids_calm"], "lullaby.mp3"),
]


def frames_for(folder):
    d = f"{CLIPS}/{folder}"
    times = json.load(open(f"{d}/times.json"))
    t0, out, j = times[0], [], 0
    for k in range(int((times[-1] - t0) * FPS) + FPS // 2):  # hold last frame 0.5s
        t = t0 + k / FPS
        while j + 1 < len(times) and times[j + 1] <= t:
            j += 1
        out.append(f"{d}/{j:05d}.jpg")
    return out


def build(name, folders, bed):
    seq = [f for folder in folders for f in frames_for(folder)]
    seq = seq[: 29 * FPS]  # Apple max 30s
    dur = len(seq) / FPS
    with tempfile.TemporaryDirectory() as tmp:
        cache = {}
        for i, src in enumerate(seq):
            if src not in cache:
                im = Image.open(src).convert("RGB")
                im = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
                top = (im.height - H) // 2
                canvas = Image.new("RGB", (W, H), (249, 246, 240))
                if top >= 0:
                    canvas.paste(im.crop((0, top, W, top + H)), (0, 0))
                else:
                    canvas.paste(im, (0, -top))
                p = f"{tmp}/c{len(cache):05d}.jpg"
                canvas.save(p, quality=95)
                cache[src] = p
            os.symlink(cache[src], f"{tmp}/f{i:05d}.jpg")
        out = f"{OUT}/{name}.mp4"
        fade = max(0.0, dur - 2)
        subprocess.run([
            FF, "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", f"{tmp}/f%05d.jpg",
            "-stream_loop", "-1", "-i", f"{SND}/{bed}",
            "-filter_complex", f"[1:a]volume=0.6,afade=t=in:d=1.5,afade=t=out:st={fade:.2f}:d=2,aformat=channel_layouts=stereo:sample_rates=44100[a];"
                               f"[0:v]fade=t=in:d=0.6,fade=t=out:st={dur - 0.8:.2f}:d=0.8,format=yuv420p[v]",
            "-map", "[v]", "-map", "[a]", "-t", f"{dur:.2f}",
            "-c:v", "libx264", "-profile:v", "high", "-level", "4.0", "-preset", "slow", "-crf", "18", "-r", str(FPS),
            "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", out,
        ], check=True)
        print(name, f"{dur:.1f}s")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for v in VIDEOS:
        build(*v)
