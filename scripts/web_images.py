"""Website image pack for stillwatercalmandsleep.com.
Usage: python3 web_images.py -> /app/store_assets/website/ (+ website.zip)
Uses the same art (store_assets/art) and real app screens (store_assets/raw) as the App Store screenshots.
"""
import os
import shutil
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(__file__))
from store_3d import ART, CREAM, RAW, SANS, SERIF, cover, phone, tilt  # noqa: E402

OUT = "/app/store_assets/website"

# (name, art background, raw app screen, tilt)
FEATURES = [
    ("quiet-mind", "hero", "1_home", 1),
    ("sleep-now", "brainwaves", "11_sleep_now", -1),
    ("story-series", "kids", "12_series", 1),
    ("bedtime", "kids", "5_kids", -1),
    ("listen", "session", "3_session", 1),
    ("breathe", "breathe", "4_breathe", -1),
    ("mood-trend", "journey", "14_mood_trend", 1),
    ("voices", "session", "15_voices", -1),
    ("calm-now", "kids", "7_calm_now", 1),
    ("check-in", "journey", "9_checkin", -1),
]


def shaded(art, w, h, top=0.0, bottom=0.25):
    """Art cropped to size with a soft dark band at the bottom (and optional top) for depth."""
    bg = cover(Image.open(f"{ART}/{art}.jpg").convert("RGB"), w, h).convert("RGBA")
    ys = np.arange(h) / h
    g = np.clip(top - ys, 0, 1) / max(top, 1e-6) * 160 * (top > 0) + np.clip(ys - (1 - bottom), 0, 1) / bottom * 170
    mask = Image.fromarray(np.repeat(g[:, None], w, 1).clip(0, 255).astype(np.uint8))
    return Image.composite(Image.new("RGBA", (w, h), (10, 14, 24, 255)), bg, mask)


def place(canvas, ph, x, y, direction, blur=40, alpha=0.5):
    sh = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    sh.paste(Image.new("RGBA", ph.size, (0, 0, 0, 255)), (x - 30 * direction, y + 50), ph.split()[3].point(lambda v: int(v * alpha)))
    canvas.alpha_composite(sh.filter(ImageFilter.GaussianBlur(blur)))
    canvas.alpha_composite(ph, (x, y))


def save_webp(img, path, w):
    img = img.convert("RGB")
    img.resize((w, int(img.height * w / img.width)), Image.LANCZOS).save(path, "WEBP", quality=86, method=6)


def feature(name, art, raw, direction):
    W, H = 1200, 1560
    c = shaded(art, W, H)
    p = tilt(phone(f"{RAW}/{raw}.jpeg", sw=640), direction)
    place(c, p, (W - p.width) // 2, 120, direction)
    for w in (1200, 600, 300):
        save_webp(c, f"{OUT}/features/{name}-{w}.webp", w)
    # bare phone with transparent background, to drop onto any section colour
    flat = phone(f"{RAW}/{raw}.jpeg", sw=640)
    flat.save(f"{OUT}/phones/{name}.png", optimize=True)
    flat.resize((flat.width // 2, flat.height // 2), Image.LANCZOS).save(f"{OUT}/phones/{name}-small.webp", "WEBP", quality=88)


def banner(w, h, title_size, sub_size, phone_w, path_base, fmt_list):
    c = shaded("panorama", w, h, bottom=0.3)
    # darken the left for text
    xs = np.arange(w) / w
    g = np.clip(0.62 - xs, 0, 1) / 0.62 * 200
    c = Image.composite(Image.new("RGBA", (w, h), (10, 14, 24, 255)), c, Image.fromarray(np.repeat(g[None, :], h, 0).astype(np.uint8)))
    d = ImageDraw.Draw(c)
    tf, sf = ImageFont.truetype(SERIF, title_size), ImageFont.truetype(SANS, sub_size)
    x, y = int(w * 0.07), int(h * 0.30)
    lines = [("Stillwater", tf, 0), ("Calm meditation & sleep", sf, int(title_size * 1.15)),
             ("for grown-ups and kids", sf, int(title_size * 1.15 + sub_size * 1.4))]
    glow = Image.new("RGBA", c.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for t, f, dy in lines:
        gd.text((x, y + dy + 4), t, font=f, fill=(0, 0, 0, 200))
    c.alpha_composite(glow.filter(ImageFilter.GaussianBlur(10)))
    for t, f, dy in lines:
        d.text((x, y + dy), t, font=f, fill=CREAM)
    p1 = tilt(phone(f"{RAW}/1_home.jpeg", sw=phone_w), -1)
    p2 = tilt(phone(f"{RAW}/11_sleep_now.jpeg", sw=phone_w), 1)
    top = int(h * 0.10)
    place(c, p2, int(w * 0.80 - p2.width / 2), top + int(h * 0.08), 1)
    place(c, p1, int(w * 0.62 - p1.width / 2), top, -1)
    out = c.convert("RGB")
    for fmt in fmt_list:
        if fmt == "jpg":
            out.save(f"{path_base}.jpg", quality=88, optimize=True, progressive=True)
        else:
            out.save(f"{path_base}.webp", "WEBP", quality=86, method=6)


def main():
    for sub in ("features", "phones"):
        os.makedirs(f"{OUT}/{sub}", exist_ok=True)
    for f in FEATURES:
        feature(*f)
        print(f[0])
    # social share preview (Facebook, iMessage, X, LinkedIn): 1200x630
    banner(1200, 630, 96, 38, 300, f"{OUT}/og-image", ["jpg"])
    # wide hero for the top of the homepage
    banner(2400, 1260, 190, 74, 600, f"{OUT}/hero-wide", ["webp", "jpg"])
    shutil.copy("/app/store_assets/app-icon-1024.png", f"{OUT}/app-icon-1024.png")
    Image.open("/app/store_assets/app-icon-1024.png").convert("RGB").resize((512, 512), Image.LANCZOS).save(f"{OUT}/icon-512.png", optimize=True)
    shutil.make_archive("/app/store_assets/website", "zip", "/app/store_assets", "website")
    print("done")


if __name__ == "__main__":
    main()
