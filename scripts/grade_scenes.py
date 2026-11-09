"""Colour-grade the in-app scene photos so they blend with Stillwater's palette.
Grown-up scenes: tritone toward ink / sage / cream, blended with the original, softer saturation, warm lift.
Kids scenes: lighter grade toward night-blue / lilac / sun so they stay bright but match the Kids corner.
Usage: python3 grade_scenes.py   (reads /app/store_assets/scenes_raw, writes /app/frontend/assets/images/scenes)
"""
import glob
import os

from PIL import Image, ImageEnhance

RAW = "/app/store_assets/scenes_raw"
OUT = "/app/frontend/assets/images/scenes"


def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


ADULT = [hexrgb("#3A3D36"), hexrgb("#7D8F7A"), hexrgb("#C9C6B4"), hexrgb("#F9F6F0")]   # ink-sage -> sage -> stone -> cream
KIDS = [hexrgb("#2E3566"), hexrgb("#8C86C2"), hexrgb("#E9C27A"), hexrgb("#FFF6E6")]    # night -> lilac -> sun -> warm white


def lut(stops):
    out = []
    n = len(stops) - 1
    for v in range(256):
        t = v / 255 * n
        i = min(int(t), n - 1)
        f = t - i
        a, b = stops[i], stops[i + 1]
        out.append(tuple(round(a[k] + (b[k] - a[k]) * f) for k in range(3)))
    return out


def grade(im, stops, mix, sat, lift):
    im = ImageEnhance.Color(im).enhance(sat)
    table = lut(stops)
    gray = im.convert("L")
    tone = Image.merge("RGB", [gray.point([table[v][k] for v in range(256)]) for k in range(3)])
    out = Image.blend(im, tone, mix)
    # gentle matte: lift the blacks a little so photos feel soft like the app
    out = out.point(lambda v: round(lift + v * (255 - lift) / 255))
    return out


for f in sorted(glob.glob(f"{RAW}/*.jpg")):
    name = os.path.basename(f)
    im = Image.open(f).convert("RGB")
    kids = name.startswith("kids_") or name == "scene_lullaby.jpg"
    g = grade(im, KIDS, 0.28, 0.9, 10) if kids else grade(im, ADULT, 0.42, 0.75, 14)
    g.save(f"{OUT}/{name}", quality=82, optimize=True, progressive=True)
    print("graded", name)
