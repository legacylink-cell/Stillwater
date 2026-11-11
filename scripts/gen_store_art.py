"""Emotional 3D background art for the App Store screenshots (Gemini Nano Banana via Emergent key).
Usage: python3 gen_store_art.py [name ...] -> /app/store_assets/art/<name>.jpg
"""
import asyncio
import base64
import io
import os
import sys

from dotenv import load_dotenv
from emergentintegrations.llm.chat import LlmChat, UserMessage
from PIL import Image

load_dotenv("/app/backend/.env")
OUT = "/app/store_assets/art"
STYLE = (
    "Tall vertical portrait composition (9:19). Cinematic soft 3D render, Pixar-meets-clay style, volumetric light, "
    "gentle depth of field, dreamy glow, emotional and tender, warm earthy palette of sage green, cream, soft gold and "
    "dusky blue. Keep the top third calm and simple (soft sky or haze) for a headline, and the middle mostly open. "
    "No text, no letters, no logos, no phones, no screens, no UI."
)
WIDE = STYLE.replace("Tall vertical portrait composition (9:19)", "Wide landscape panorama composition (16:9)").replace(
    "Keep the top third calm and simple (soft sky or haze) for a headline, and the middle mostly open.",
    "Keep the left third calm and simple (soft sky, mist and still water) for a headline; main subject on the far right.",
)
PROMPTS = {
    "panorama": "ONE single seamless wide panoramic painting (aspect 4:3), full bleed edge to edge, absolutely no panels, no borders, no frames, no dividing lines, no split screen. "
                "Left third: a woman peacefully asleep on a glowing lily pad on a calm moonlit lake, fireflies. "
                "Middle third: soft luminous sound waves rising from the water into a starry sky under a big glowing moon. "
                "Right third: the lakeside cottage with a warm lit window, inside a parent and small child snuggled under a quilt, paper stars. "
                "A single flowing ribbon of golden light connects all three parts. Cinematic soft 3D render, Pixar-meets-clay, "
                "volumetric light, dreamy glow, tender and emotional, palette of sage, cream, soft gold and dusky blue. "
                "Keep the top quarter calm sky for headlines and the centre of each third fairly open. No text, no phones, no UI.",
    "banner": f"A wide moonlit lake at night, a woman peacefully asleep floating on a glowing lily pad on the far right, "
              f"gentle luminous sound waves rippling across the water, fireflies, a soft crescent moon, distant misty hills. "
              f"Finally letting go. {WIDE}",
    "hero": f"A tired woman finally asleep, smiling softly, floating on a calm moonlit lake on a glowing lily pad, "
            f"tiny fireflies, ripples of gentle light spreading from her. A feeling of finally letting go. {STYLE}",
    "brainwaves": f"A translucent glowing human head in profile made of soft light, slow luminous sound waves flowing "
                  f"out of it and turning into calm ocean ripples under a starry night sky, a crescent moon. Peaceful sleep. {STYLE}",
    "kids": f"A cosy bedroom at night, a parent and a small child snuggled under a quilt, the child drifting to sleep, "
            f"a warm night-light and floating paper stars and a friendly glowing moon outside the window. Pure tenderness. {STYLE}",
    "session": f"A person sitting cross-legged on a smooth rock by a still turquoise sea at golden hour, eyes closed, "
               f"shoulders relaxed, soft wind, glowing particles. Deep calm. {STYLE}",
    "breathe": f"A soft glowing orb of light expanding over a misty lavender field at dawn, like a breath in, petals "
               f"lifting gently. Ease. {STYLE}",
    "journey": f"A winding path of glowing stepping stones across a calm misty lake toward a warm sunrise, each stone "
               f"brighter than the last. Hope and progress. {STYLE}",
}


async def one(name, prompt):
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"store_art_{name}", system_message="You create images.")
    chat.with_model("gemini", "gemini-3.1-flash-image-preview").with_params(modalities=["image", "text"])
    for attempt in range(3):
        try:
            _, images = await chat.send_message_multimodal_response(UserMessage(text=prompt))
            if images:
                im = Image.open(io.BytesIO(base64.b64decode(images[0]["data"]))).convert("RGB")
                im.save(f"{OUT}/{name}.jpg", quality=92)
                print("saved", name, im.size)
                return
        except Exception as e:
            print("retry", name, attempt, e)
    print("FAILED", name)


async def main(names):
    os.makedirs(OUT, exist_ok=True)
    await asyncio.gather(*(one(n, PROMPTS[n]) for n in names))


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:] or list(PROMPTS)))
