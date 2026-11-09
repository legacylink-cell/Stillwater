"""App Store product-page header art: 5244x2950 and 3840x1646.
Usage: python3 header_art.py -> /app/store_assets/header/*.png
"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

RAW = "/app/store_assets/raw"
OUT = "/app/store_assets/header"
ICON = "/app/store_assets/app-icon-1024.png"
SERIF = "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf"
PHOTO = "/app/store_assets/header/photos/lake_dawn.png"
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
    # Full-bleed misty-lake photo (cover crop) with a soft cream fade on the left so the words stay readable.
    photo = Image.open(PHOTO).convert("RGB")
    sc = max(W / photo.width, H / photo.height)
    photo = photo.resize((round(photo.width * sc), round(photo.height * sc)), Image.LANCZOS)
    px, py = (photo.width - W) // 2, (photo.height - H) // 2
    c = photo.crop((px, py, px + W, py + H)).convert("RGBA")
    fade = Image.new("L", (W, 1))
    for xx in range(W):
        fade.putpixel((xx, 0), int(170 * max(0.0, 1 - xx / (W * 0.5)) ** 1.6))
    veil = Image.new("RGBA", (W, H), (*CREAM, 255))
    veil.putalpha(fade.resize((W, H)))
    c.alpha_composite(veil)

    # phones (right), kept inside the centre-safe area App Store shows on every device
    u = min(H, int(W * 0.43))  # text/phone scale so wide & tall formats both fit
    ph = min(int(H * 0.72), int(W * 0.25))
    imgs = [phone(n, ph if i == 1 else int(ph * 0.88)) for i, n in enumerate(PHONES)]
    gap = int(H * 0.03)
    total = sum(i.width for i in imgs) + gap * 2
    x = int(W * 0.88) - total
    for i, im in enumerate(imgs):
        y = (H - im.height) // 2 + (0 if i == 1 else int(u * 0.04))
        shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(shadow).rounded_rectangle([x + 20, y + 40, x + im.width + 20, y + im.height + 40], im.width // 8, fill=(0, 0, 0, 55))
        c.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(H // 60)))
        c.alpha_composite(im, (x, y))
        x += im.width + gap

    # text (left)
    d = ImageDraw.Draw(c)
    lx = int(W * 0.11)
    hf = ImageFont.truetype(SERIF, int(u * 0.085))
    y = (H - int(u * 0.36)) // 2 + int(u * 0.05)
    for line in ["Breathe, rest and", "sleep, gently."]:
        d.text((lx, y), line, font=hf, fill=INK)
        y += int(u * 0.105)
    sf = ImageFont.truetype(SANS, int(u * 0.036))
    d.text((lx, y + int(u * 0.035)), "Personal meditations, calm voices", font=sf, fill=MUTED)
    d.text((lx, y + int(u * 0.085)), "& bedtime stories for kids", font=sf, fill=MUTED)
    return c.convert("RGB")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for W, H in SIZES:
        build(W, H).save(f"{OUT}/header_{W}x{H}.png", optimize=True)
        print("saved", W, H)
