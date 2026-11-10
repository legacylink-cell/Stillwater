"""Landscape promo images in the exact sizes the upload asked for: 5244x2950, 3840x2560, 1920x1280.
Usage: python3 store_banner.py -> /app/store_assets/landscape/*.png
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(__file__))
from store_3d import ART, RAW, SANS, SERIF, CREAM, cover, phone, tilt  # noqa: E402
from PIL import ImageFont  # noqa: E402

OUT = "/app/store_assets/landscape"
SIZES = [(5244, 2950), (3840, 2560), (1920, 1280)]
BASE_W = 3840  # design at this width, then scale
PHONES = [("1_home", 1), ("0_brainwaves", 1), ("5_kids", -1)]


def build(W, H):
    s = W / BASE_W
    bg = cover(Image.open(f"{ART}/banner.jpg").convert("RGB"), W, H).convert("RGBA")
    # soft dark wash on the left for the headline
    wash = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(wash)
    for i in range(0, int(W * 0.55), max(1, int(8 * s))):
        d.rectangle([i, 0, i + int(8 * s), H], fill=int(170 * (1 - i / (W * 0.55)) ** 1.4))
    bg = Image.composite(Image.new("RGBA", (W, H), (10, 14, 22, 255)), bg, wash)

    # headline block
    tf = ImageFont.truetype(SERIF, int(210 * s))
    sf = ImageFont.truetype(SANS, int((66 if W / H < 1.6 else 78) * s))
    bf = ImageFont.truetype(SANS, int(62 * s))
    x0 = int(230 * s)
    lines = [("Stillwater", bf, CREAM), ("Finally,", tf, CREAM), ("a quiet mind.", tf, CREAM)]
    sub = ["Meditations written for how you feel,", "brainwave sounds for deep sleep,", "and gentle bedtime stories for kids."]
    block_h = int(62 * s) + 40 * s + 2 * int(240 * s) + 50 * s + 3 * int(108 * s)
    y = int((H - block_h) / 2)
    pos = []
    pos.append((lines[0], y)); y += int(62 * s) + int(40 * s)
    pos.append((lines[1], y)); y += int(240 * s)
    pos.append((lines[2], y)); y += int(240 * s) + int(50 * s)
    for t in sub:
        pos.append(((t, sf, (232, 226, 214)), y)); y += int(108 * s)
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    for (t, f, _), ly in pos:
        sd.text((x0, ly + 8 * s), t, font=f, fill=(0, 0, 0, 170))
    bg.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(18 * s)))
    td = ImageDraw.Draw(bg)
    for (t, f, c), ly in pos:
        td.text((x0, ly), t, font=f, fill=c)

    # three 3D phones, the middle one forward
    narrow = W / H < 1.6
    ph_h = int(H * (0.66 if narrow else 0.78))
    xs = [0.60, 0.73, 0.86] if narrow else [0.47, 0.61, 0.75]
    for i, ((raw, direction), fx) in enumerate(zip(PHONES, xs)):
        p = tilt(phone(f"{RAW}/{raw}.jpeg"), direction)
        scale = (ph_h if i == 1 else int(ph_h * 0.88)) / p.height
        p = p.resize((int(p.width * scale), int(p.height * scale)), Image.LANCZOS)
        px, py = int(W * fx - p.width / 2), int((H - p.height) / 2 + (0 if i == 1 else 40 * s))
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sh.paste(Image.new("RGBA", p.size, (0, 0, 0, 255)), (px - int(40 * s), py + int(60 * s)), p.split()[3].point(lambda v: int(v * 0.5)))
        bg.alpha_composite(sh.filter(ImageFilter.GaussianBlur(50 * s)))
        if i != 1:
            bg.alpha_composite(p, (px, py))
        else:
            middle = (p, px, py)
    p, px, py = middle
    bg.alpha_composite(p, (px, py))  # on top of its neighbours

    out = bg.convert("RGB")
    out.save(f"{OUT}/stillwater_{W}x{H}.png", optimize=True)
    out.save(f"{OUT}/stillwater_{W}x{H}.jpg", quality=92)
    print(W, H)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for w, h in SIZES:
        build(w, h)
