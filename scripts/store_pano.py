"""Search-result set: one continuous 3D scene split across the first 3 App Store screenshots.
Usage: python3 store_pano.py -> replaces 1-3 in /app/store_assets/screenshots-3d (1320x2868) and -6.3 (1206x2622)
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(__file__))
from store_3d import ART, CREAM, OUT, RAW, SANS, SERIF, H, W, cover, phone, tilt  # noqa: E402

PANELS = [  # file, raw, headline, subline, phone x-centre (fraction of panel), tilt
    ("1_quiet_mind", "1_home", "Finally,\na quiet mind.", "Meditations written for\nhow you feel tonight", 0.64, -1),
    ("2_sleep", "0_brainwaves", "Sleep, finally.", "Science-backed brainwave\nsounds & sleep music", 0.50, 1),
    ("3_bedtime", "5_kids", "Bedtime,\nwithout the battle.", "Gentle voiced stories\nfor ages 4–10", 0.36, 1),
]


def main():
    pano = cover(Image.open(f"{ART}/panorama.jpg").convert("RGB"), W * 3, H).convert("RGBA")
    # darken the sky band for headlines, and the very bottom for depth
    ys = np.arange(H) / H
    g = np.clip(0.42 - ys * 1.1, 0, 1) * 330 + np.clip(ys - 0.8, 0, 1) * 350
    shade = Image.fromarray(np.repeat(g[:, None], W * 3, 1).clip(0, 255).astype(np.uint8))
    pano = Image.composite(Image.new("RGBA", pano.size, (10, 14, 24, 255)), pano, shade)

    tf, sf = ImageFont.truetype(SERIF, 150), ImageFont.truetype(SANS, 58)
    for i, (name, raw, title, sub, fx, direction) in enumerate(PANELS):
        panel = pano.crop((i * W, 0, (i + 1) * W, H))
        d = ImageDraw.Draw(panel)
        lines, y = [], 200
        for t in title.split("\n"):
            lines.append((t, tf, y))
            y += 170
        y += 30
        for t in sub.split("\n"):
            lines.append((t, sf, y))
            y += 76
        glow = Image.new("RGBA", panel.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        for t, f, ly in lines:
            gd.text(((W - d.textlength(t, font=f)) / 2, ly + 6), t, font=f, fill=(0, 0, 0, 200))
        panel.alpha_composite(glow.filter(ImageFilter.GaussianBlur(16)))
        for t, f, ly in lines:
            d.text(((W - d.textlength(t, font=f)) / 2, ly), t, font=f, fill=CREAM)

        # phone rises from the bottom edge, beside the scene's subject
        p = tilt(phone(f"{RAW}/{raw}.jpeg", sw=700), direction)
        top = y + 120
        px = int(W * fx - p.width / 2)
        sh = Image.new("RGBA", panel.size, (0, 0, 0, 0))
        sh.paste(Image.new("RGBA", p.size, (0, 0, 0, 255)), (px - 40 * direction, top + 70), p.split()[3].point(lambda v: int(v * 0.55)))
        panel.alpha_composite(sh.filter(ImageFilter.GaussianBlur(45)))
        panel.alpha_composite(p, (px, top))

        out = panel.convert("RGB")
        out.save(f"{OUT}/{name}.png", optimize=True)
        out.resize((1206, 2622), Image.LANCZOS).save(f"{OUT}-6.3/{name}.png", optimize=True)
        print(name)


if __name__ == "__main__":
    main()
