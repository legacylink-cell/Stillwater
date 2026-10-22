"""App Store product-page header art: 5244x2950 and 3840x1646.
Usage: python3 header_art.py -> /app/store_assets/header/*.png
"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

RAW = "/app/store_assets/raw"
OUT = "/app/store_assets/header"
ICON = "/app/store_assets/app-icon-1024.png"
SERIF = "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf"
SANS = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
SAGE, CREAM, INK, MUTED = (125, 143, 122), (249, 246, 240), (44, 42, 40), (110, 104, 98)
SIZES = [(5244, 2950), (3840, 1646)]
PHONES = ["5_kids", "1_home", "3_session"]


def rounded(im, r):
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, *im.size], r, fill=255)
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste(im, (0, 0), mask)
    return out


def phone(name, h):
    shot = Image.open(f"{RAW}/{name}.jpeg").convert("RGB")
    w = int(h * shot.width / shot.height)
    shot = shot.resize((w, h), Image.LANCZOS)
    bez = int(h * 0.018)
    frame = Image.new("RGB", (w + bez * 2, h + bez * 2), INK)
    frame.paste(rounded(shot, int(w * 0.11)), (bez, bez), rounded(shot, int(w * 0.11)))
    return rounded(frame, int(w * 0.13))


def ripples(canvas, cx, cy, base):
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for i in range(1, 7):
        r = base * i
        d.ellipse([cx - r, cy - r * 0.42, cx + r, cy + r * 0.42], outline=(*SAGE, max(18, 70 - i * 9)), width=max(3, base // 40))
    canvas.alpha_composite(layer)


def build(W, H):
    c = Image.new("RGBA", (W, H), (*CREAM, 255))
    # soft sage glow on the right
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([int(W * 0.48), int(-H * 0.2), int(W * 1.15), int(H * 1.2)], fill=(*SAGE, 70))
    c.alpha_composite(glow.filter(ImageFilter.GaussianBlur(H // 8)))
    ripples(c, int(W * 0.74), int(H * 0.88), int(min(H, W * 0.43) * 0.12))

    # phones (right)
    u = min(H, int(W * 0.43))  # text/phone scale so wide & tall formats both fit
    ph = min(int(H * 0.78), int(W * 0.33))
    imgs = [phone(n, ph if i == 1 else int(ph * 0.88)) for i, n in enumerate(PHONES)]
    gap = int(H * 0.03)
    total = sum(i.width for i in imgs) + gap * 2
    x = int(W * 0.95) - total
    for i, im in enumerate(imgs):
        y = (H - im.height) // 2 + (0 if i == 1 else int(u * 0.04))
        shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(shadow).rounded_rectangle([x + 20, y + 40, x + im.width + 20, y + im.height + 40], im.width // 8, fill=(0, 0, 0, 55))
        c.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(H // 60)))
        c.alpha_composite(im, (x, y))
        x += im.width + gap

    # text (left)
    d = ImageDraw.Draw(c)
    lx = int(W * 0.07)
    icon_s = int(u * 0.15)
    icon = rounded(Image.open(ICON).convert("RGB").resize((icon_s, icon_s), Image.LANCZOS), int(icon_s * 0.22))
    ty = (H - int(u * 0.62)) // 2
    c.alpha_composite(icon, (lx, ty))
    nf = ImageFont.truetype(SERIF, int(u * 0.075))
    d.text((lx + icon_s + int(u * 0.03), ty + icon_s // 2), "Stillwater", font=nf, fill=INK, anchor="lm")
    hf = ImageFont.truetype(SERIF, int(u * 0.085))
    y = ty + icon_s + int(u * 0.07)
    for line in ["Breathe, rest and", "sleep, gently."]:
        d.text((lx, y), line, font=hf, fill=INK)
        y += int(u * 0.105)
    sf = ImageFont.truetype(SANS, int(u * 0.032))
    d.text((lx, y + int(u * 0.03)), "Personal meditations, calm voices & bedtime stories for kids", font=sf, fill=MUTED)
    return c.convert("RGB")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for W, H in SIZES:
        build(W, H).save(f"{OUT}/header_{W}x{H}.png", optimize=True)
        print("saved", W, H)
