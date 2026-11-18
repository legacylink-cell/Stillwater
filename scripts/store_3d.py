"""Emotional 3D App Store screenshots: AI 3D art background + tilted 3D iPhone showing the real app.
Usage: python3 store_3d.py -> /app/store_assets/screenshots-3d/*.png (1320x2868) and screenshots-3d-6.3/ (1206x2622)
Needs: /app/store_assets/art/*.jpg (gen_store_art.py) and /app/store_assets/raw/*.jpeg (capture_store.py)
"""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1320, 2868
ART, RAW = "/app/store_assets/art", "/app/store_assets/raw"
OUT = "/app/store_assets/screenshots-3d"
SERIF = "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf"
SANS = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
CREAM = (249, 246, 240)

# (file, art, raw screenshot, headline, subline, tilt direction)
FRAMES = [
    ("1_quiet_mind", "hero", "1_home", "Finally,\na quiet mind.", "Meditations written for how you feel tonight", 1),
    ("2_sleep_now", "brainwaves", "11_sleep_now", "One tap.\nThen sleep.", "Deep Delta sound and soft pads\nthat fade away after 30 minutes", -1),
    ("3_story_series", "kids", "12_series", "Their favourite story\nnever has to end.", "A new chapter of the same adventure,\nnight after night", 1),
    ("4_bedtime", "kids", "5_kids", "Bedtime,\nwithout the battle.", "Gentle voiced stories for ages 4–10", -1),
    ("5_listen", "session", "3_session", "Close your eyes.\nJust listen.", "Warm, natural voices, rain or ocean beneath", 1),
    ("6_breathe", "breathe", "4_breathe", "One slow breath\nchanges everything.", "Box, 4-7-8 and calm breathing", -1),
    ("7_journey", "journey", "6_journey", "Watch yourself\nsoften.", "Replay favourites free · gentle streaks", 1),
]


def cover(im, w, h):
    s = max(w / im.width, h / im.height)
    im = im.resize((int(im.width * s + 1), int(im.height * s + 1)), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((x, y, x + w, y + h))


def phone(shot_path, sw=640):
    """Flat iPhone: titanium rim, black bezel, screen, dynamic island."""
    shot = Image.open(shot_path).convert("RGB")
    sh = int(shot.height * sw / shot.width)
    shot = shot.resize((sw, sh), Image.LANCZOS)
    bez, rim = 22, 6
    pw, ph = sw + 2 * (bez + rim), sh + 2 * (bez + rim)
    r = 120
    body = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    d = ImageDraw.Draw(body)
    d.rounded_rectangle([0, 0, pw - 1, ph - 1], r, fill=(168, 164, 156, 255))  # titanium rim
    d.rounded_rectangle([2, 2, pw - 3, ph - 3], r - 2, outline=(225, 222, 214, 255), width=2)  # rim highlight
    d.rounded_rectangle([rim, rim, pw - rim - 1, ph - rim - 1], r - rim, fill=(14, 14, 14, 255))
    mask = Image.new("L", (sw, sh), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, sw - 1, sh - 1], r - rim - bez, fill=255)
    body.paste(shot, (rim + bez, rim + bez), mask)
    iw, ih = int(sw * 0.3), 34
    d.rounded_rectangle([(pw - iw) // 2, rim + bez + 20, (pw + iw) // 2, rim + bez + 20 + ih], ih // 2, fill=(0, 0, 0, 255))
    # soft glass sheen across the screen
    sheen = Image.new("L", (pw, ph), 0)
    ImageDraw.Draw(sheen).polygon([(0, 0), (int(pw * 0.55), 0), (0, int(ph * 0.45))], fill=34)
    sheen = sheen.filter(ImageFilter.GaussianBlur(60))
    body = Image.composite(Image.new("RGBA", (pw, ph), (255, 255, 255, 255)), body, Image.fromarray(np.minimum(np.array(sheen), np.array(body.split()[3]))))
    return body


def coeffs(src, dst):
    """Perspective coefficients mapping output (dst) points back to input (src) points."""
    A, B = [], []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
        B += [u, v]
    return np.linalg.solve(np.array(A, float), np.array(B, float)).tolist()


def tilt(img, direction):
    """Turn the phone ~20° in 3D: the far edge gets shorter and narrower, plus a visible side edge."""
    w, h = img.size
    k, squeeze = 0.075, 0.84
    nw = int(w * squeeze)
    if direction > 0:  # right edge far away
        dst = [(0, 0), (nw, h * k), (nw, h * (1 - k)), (0, h)]
    else:
        dst = [(0, h * k), (nw, 0), (nw, h), (0, h * (1 - k))]
    src = [(0, 0), (w, 0), (w, h), (0, h)]
    out = img.transform((nw, h), Image.PERSPECTIVE, coeffs(src, dst), Image.BICUBIC)
    # side thickness: a darker sliver along the near edge
    edge = 16
    full = Image.new("RGBA", (nw + edge, h), (0, 0, 0, 0))
    a = out.split()[3]
    side = Image.new("RGBA", out.size, (92, 90, 86, 255))
    side.putalpha(a)
    if direction > 0:
        for i in range(edge, 0, -2):
            full.alpha_composite(side, (edge - i, 0))
        full.alpha_composite(out, (edge, 0))
    else:
        for i in range(edge, 0, -2):
            full.alpha_composite(side, (i, 0))
        full.alpha_composite(out, (0, 0))
    return full


def text_block(canvas, title, sub):
    d = ImageDraw.Draw(canvas)
    tf, sf = ImageFont.truetype(SERIF, 128), ImageFont.truetype(SANS, 50)
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    y = 190
    lines = []
    for line in title.split("\n"):
        lines.append((line, tf, y))
        y += 150
    y += 26
    for line in sub.split("\n"):
        lines.append((line, sf, y))
        y += 66
    for line, f, ly in lines:
        w = d.textlength(line, font=f)
        ld.text(((W - w) / 2, ly + 6), line, font=f, fill=(10, 14, 20, 190))
    canvas.alpha_composite(layer.filter(ImageFilter.GaussianBlur(14)))
    for line, f, ly in lines:
        w = d.textlength(line, font=f)
        d.text(((W - w) / 2, ly), line, font=f, fill=CREAM)
    return y


def build(name, art, raw, title, sub, direction):
    bg = cover(Image.open(f"{ART}/{art}.jpg").convert("RGB"), W, H).convert("RGBA")
    # darken the top for the headline and the bottom for depth
    grad = np.zeros((H, 1), np.float32)
    ys = np.arange(H) / H
    grad[:, 0] = np.clip(0.55 - ys * 1.4, 0, 1) * 200 + np.clip(ys - 0.72, 0, 1) * 300
    shade = Image.fromarray(np.repeat(grad, W, 1).astype(np.uint8))
    bg = Image.composite(Image.new("RGBA", (W, H), (12, 16, 22, 255)), bg, shade)
    bottom_text = text_block(bg, title, sub)

    ph = tilt(phone(f"{RAW}/{raw}.jpeg"), direction)
    x = W - ph.width - 70 if direction > 0 else 70
    y = max(bottom_text + 90, 900)
    # long soft shadow cast onto the scene
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    a = ph.split()[3].point(lambda v: int(v * 0.55))
    sh.paste(Image.new("RGBA", ph.size, (0, 0, 0, 255)), (x - 50 * direction, y + 60), a)
    bg.alpha_composite(sh.filter(ImageFilter.GaussianBlur(45)))
    # warm glow behind the phone so it feels lit by the scene
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([x - 80, y + 200, x + ph.width + 80, y + ph.height - 200], fill=(255, 230, 190, 70))
    bg.alpha_composite(glow.filter(ImageFilter.GaussianBlur(120)))
    bg.alpha_composite(ph, (x, y))

    out = bg.convert("RGB")
    out.save(f"{OUT}/{name}.png", optimize=True)
    out.resize((1206, 2622), Image.LANCZOS).save(f"{OUT}-6.3/{name}.png", optimize=True)
    print(name)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(OUT + "-6.3", exist_ok=True)
    for f in FRAMES:
        build(*f)
