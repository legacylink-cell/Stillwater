"""Turn the raw AI icon options into proper full-bleed app icons + a side-by-side preview.
Run: python3 /app/scripts/finish_icons.py
"""
from PIL import Image, ImageDraw, ImageOps
import numpy as np

DIR = "/app/frontend/assets/images/icon-options"
SAGE = (125, 143, 122)
CREAM = (249, 246, 240)


def motif_mask(i: int) -> Image.Image:
    im = Image.open(f"{DIR}/option-{i}.png").convert("RGBA")
    arr = np.asarray(im).astype(np.float32)
    alpha = arr[..., 3] / 255.0
    if i == 3:  # cream drawn on a sage rounded square -> keep only the bright cream parts
        lum = arr[..., :3].mean(axis=2)
        alpha = alpha * np.clip((lum - 175) / 45, 0, 1)
    return Image.fromarray((alpha * 255).astype(np.uint8), "L")


def place(mask: Image.Image, size: int, fill: float) -> Image.Image:
    """Crop to the motif and center it so its longest side is `fill` of the canvas."""
    box = mask.getbbox()
    m = mask.crop(box)
    scale = (size * fill) / max(m.size)
    m = m.resize((max(1, int(m.width * scale)), max(1, int(m.height * scale))), Image.LANCZOS)
    canvas = Image.new("L", (size, size), 0)
    canvas.paste(m, ((size - m.width) // 2, (size - m.height) // 2))
    return canvas


def icon(mask, size=1024, fill=0.58):
    bg = Image.new("RGB", (size, size), SAGE)
    bg.paste(Image.new("RGB", (size, size), CREAM), (0, 0), place(mask, size, fill))
    return bg


def adaptive_fg(mask, size=1024):
    # Android adaptive icons crop to the centre ~66%, so the motif stays smaller.
    fg = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    fg.paste(Image.new("RGBA", (size, size), CREAM + (255,)), (0, 0), place(mask, size, 0.42))
    return fg


def rounded(img: Image.Image, radius_ratio=0.225):
    m = Image.new("L", img.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, img.width - 1, img.height - 1], radius=int(img.width * radius_ratio), fill=255)
    out = img.convert("RGBA")
    out.putalpha(m)
    return out


if __name__ == "__main__":
    sheet = Image.new("RGB", (3 * 360 + 4 * 40, 440), CREAM)
    for i in (1, 2, 3):
        mask = motif_mask(i)
        ic = icon(mask)
        ic.save(f"{DIR}/final-{i}-icon.png")
        adaptive_fg(mask).save(f"{DIR}/final-{i}-adaptive.png")
        rounded(ic).save(f"{DIR}/final-{i}-splash.png")
        thumb = rounded(ic.resize((360, 360), Image.LANCZOS))
        x = 40 + (i - 1) * 400
        sheet.paste(thumb, (x, 40), thumb)
        d = ImageDraw.Draw(sheet)
        d.text((x + 165, 410), f"Option {i}", fill=(44, 42, 40))
    sheet.save(f"{DIR}/preview.png")
    print("done")
