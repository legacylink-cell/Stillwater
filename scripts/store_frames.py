"""Builds App Store screenshots (1320x2868, iPhone 6.9") from raw app captures.
Usage: python3 store_frames.py <raw_dir>  -> /app/store_assets/screenshots/*.png
"""
import os
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1320, 2868
OUT = "/app/store_assets/screenshots"
SERIF = "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf"
SANS = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
SAGE, CREAM, INK, NIGHT = (125, 143, 122), (249, 246, 240), (44, 44, 40), (61, 72, 108)

FRAMES = [
    ("1_home", "Meditations written\nfor how you feel", "A new guided session, every time", CREAM, INK),
    ("2_generate", "Tell it what's\non your mind", "Pick a mood, a length, a calm voice", SAGE, CREAM),
    ("3_session", "Close your eyes\nand simply listen", "Five soft guide voices, rain or ocean beneath", CREAM, INK),
    ("4_breathe", "Breathe slower\nin a minute", "Box, 4-7-8 and calm breathing", SAGE, CREAM),
    ("5_kids", "Bedtime, made\ngentle", "Calm stories & playful breathing for ages 4–10", NIGHT, CREAM),
    ("6_journey", "Replay every\nmeditation, free", "Your library, milestones and quiet streaks", CREAM, INK),
    ("7_calm_now", "Meltdown?\nCalm now.", "90 seconds of what to say and how to breathe", NIGHT, CREAM),
    ("8_badges", "Gentle milestones\nalong the way", "Celebrate 7 days of calm, and more", SAGE, CREAM),
    ("9_checkin", "How are you,\nreally?", "An evening check-in that shapes your next meditation", CREAM, INK),
    ("10_voices", "Choose the voice\nthat calms you", "Three women, two men, all soft and slow", SAGE, CREAM),
]


def rounded(im, r):
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, im.size[0], im.size[1]], r, fill=255)
    out = Image.new("RGBA", im.size)
    out.paste(im, (0, 0), mask)
    return out


def build(raw_dir, name, title, sub, bg, fg):
    canvas = Image.new("RGB", (W, H), bg)
    d = ImageDraw.Draw(canvas)
    tf, sf = ImageFont.truetype(SERIF, 118), ImageFont.truetype(SANS, 52)
    y = 210
    for line in title.split("\n"):
        w = d.textlength(line, font=tf)
        d.text(((W - w) / 2, y), line, font=tf, fill=fg)
        y += 138
    w = d.textlength(sub, font=sf)
    d.text(((W - w) / 2, y + 30), sub, font=sf, fill=fg + (0,) if False else fg)
    shot = Image.open(os.path.join(raw_dir, f"{name}.jpeg")).convert("RGB")
    sw = int(W * 0.72)
    sh = int(shot.size[1] * sw / shot.size[0])
    shot = rounded(shot.resize((sw, sh), Image.LANCZOS), 90)
    top = y + 140
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([(W - sw) / 2, top + 24, (W + sw) / 2, top + sh + 24], 90, fill=(0, 0, 0, 70))
    canvas.paste(shadow.filter(ImageFilter.GaussianBlur(40)), (0, 0), shadow.filter(ImageFilter.GaussianBlur(40)))
    canvas.paste(shot, ((W - sw) // 2, top), shot)
    canvas.save(os.path.join(OUT, f"{name}.png"), optimize=True)
    os.makedirs(OUT + "-6.3", exist_ok=True)
    canvas.resize((1206, 2622), Image.LANCZOS).save(os.path.join(OUT + "-6.3", f"{name}.png"), optimize=True)
    print(name, canvas.size)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for f in FRAMES:
        build(sys.argv[1], *f)
