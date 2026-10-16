"""One-off: generate 3 Stillwater app icon options with GPT Image 1.
Run: python3 /app/scripts/gen_icons.py -> /app/frontend/assets/images/icon-options/option-{1,2,3}.png
"""
import asyncio
import os
from dotenv import load_dotenv
from emergentintegrations.llm.openai.image_generation import OpenAIImageGeneration

load_dotenv("/app/backend/.env")
OUT = "/app/frontend/assets/images/icon-options"

BASE = (
    "A premium iOS app icon, square, full-bleed edge to edge with NO rounded corners, NO border, NO text, "
    "NO letters, NO shadow frame. Flat solid muted sage green background (#7D8F7A). A single centered minimal "
    "motif in soft warm cream (#F9F6F0), simple bold shapes that stay readable at very small sizes, generous "
    "padding (motif fills about 55% of the canvas), calm, serene, elegant, modern minimal meditation brand. "
)
PROMPTS = [
    BASE + "Motif: one soft, gently curved feather, smooth and minimal, tilted slightly.",
    BASE + "Motif: a single water drop above three soft concentric ripple rings, like a still pond.",
    BASE + "Motif: a small soft feather floating just above two gentle water ripple lines.",
]


async def main():
    os.makedirs(OUT, exist_ok=True)
    gen = OpenAIImageGeneration(api_key=os.environ["EMERGENT_LLM_KEY"])

    async def one(i, p):
        imgs = await gen.generate_images(prompt=p, model="gpt-image-1", number_of_images=1)
        path = f"{OUT}/option-{i}.png"
        with open(path, "wb") as f:
            f.write(imgs[0])
        print("saved", path)

    await asyncio.gather(*(one(i + 1, p) for i, p in enumerate(PROMPTS)))


asyncio.run(main())
