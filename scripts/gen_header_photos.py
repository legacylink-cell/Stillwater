"""Generate calm photo-style artwork for App Store header (Gemini Nano Banana).
Usage: python3 gen_header_photos.py -> /app/store_assets/header/photos/*.png
"""
import asyncio
import base64
import os

from dotenv import load_dotenv
from emergentintegrations.llm.chat import LlmChat, UserMessage

load_dotenv("/app/backend/.env")
OUT = "/app/store_assets/header/photos"
STYLE = ("Wide cinematic landscape photograph, 16:9, soft natural light, muted earthy palette of sage green, "
         "warm cream and soft stone, gentle film grain, peaceful and premium, no text, no logos, no people's faces visible.")
PROMPTS = {
    "lake_dawn": "A still misty lake at dawn, soft fog over calm water, a few reeds and a single smooth stone in the foreground, "
                 "gentle ripples spreading, pale cream sky. Left third of the image is calm open sky and water (empty space).",
    "bedtime": "A cozy dim children's bedroom at night seen from the doorway, warm lamp glow, a parent's hand resting on a soft "
               "blanket over a sleeping child (face hidden by pillow), plush toy, stars night light on the ceiling, calm and safe.",
}


async def one(name, prompt):
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"hdr_{name}", system_message="You create images.")
    chat.with_model("gemini", "gemini-3.1-flash-image-preview").with_params(modalities=["image", "text"])
    _, images = await chat.send_message_multimodal_response(UserMessage(text=f"{prompt} {STYLE}"))
    if not images:
        print("no image", name)
        return
    open(f"{OUT}/{name}.png", "wb").write(base64.b64decode(images[0]["data"]))
    print("saved", name)


async def main():
    os.makedirs(OUT, exist_ok=True)
    await asyncio.gather(*(one(n, p) for n, p in PROMPTS.items()))


asyncio.run(main())
