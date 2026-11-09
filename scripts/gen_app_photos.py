"""Generate vibrant nature photos bundled inside the app (Gemini Nano Banana).
Usage: python3 gen_app_photos.py [name ...]  -> /app/frontend/assets/images/scenes/<name>.jpg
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
OUT = "/app/frontend/assets/images/scenes"
STYLE = ("Vibrant, rich, warm nature photograph, beautiful natural light, vivid but calming colours, high detail, "
         "peaceful mood, no people, no text, no logos.")
KIDS = ("Magical, bright and friendly nature photograph for a children's bedtime app, soft glow, vivid colours, "
        "dreamy and safe, no people, no text.")
PROMPTS = {
    "today_morning": f"Sunrise over a misty green valley with golden light and dew on wildflowers. {STYLE}",
    "today_afternoon": f"A sunlit forest clearing with tall ferns, dappled light and a clear stream. {STYLE}",
    "today_evening": f"A calm lake at sunset with pink and amber sky reflected in still water, distant hills. {STYLE}",
    "scene_rain": f"Close view of rain falling on lush green leaves and a quiet pond with ripples, moody soft light. {STYLE}",
    "scene_ocean": f"Gentle turquoise ocean waves rolling onto a pale sandy beach at golden hour. {STYLE}",
    "scene_off": f"A tranquil pine forest with soft morning fog and sun rays between the trees, mossy ground. {STYLE}",
    "scene_lullaby": f"A meadow under a deep blue starry night sky with a big glowing moon and fireflies. {KIDS}",
    "breathe_box": f"Smooth stacked river stones beside a clear calm mountain lake, crisp blue sky. {STYLE}",
    "breathe_478": f"Lavender field at dusk with a soft purple and peach sky. {STYLE}",
    "breathe_calm": f"Soft rolling sand dunes at sunrise with gentle wind patterns and warm light. {STYLE}",
    "kids_bedtime": f"A cosy treehouse in a big tree glowing with warm lights under a starry night sky. {KIDS}",
    "kids_worried": f"A small lighthouse shining warm light over a calm sea at twilight, gentle and safe. {KIDS}",
    "kids_wiggly": f"A bright meadow full of colourful butterflies and flowers in the sunshine. {KIDS}",
    "kids_bigfeelings": f"A big soft rainbow over green hills after rain, sparkling puddles. {KIDS}",
    "kids_grumpy": f"Fluffy pink and orange clouds drifting over a peaceful sunset sea. {KIDS}",
    "kids_happy": f"A sunny beach with colourful shells and tiny waves under a bright blue sky. {KIDS}",
}


async def one(name, prompt):
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"scene_{name}", system_message="You create images.")
    chat.with_model("gemini", "gemini-3.1-flash-image-preview").with_params(modalities=["image", "text"])
    for attempt in range(2):
        try:
            _, images = await chat.send_message_multimodal_response(UserMessage(text=prompt))
            if images:
                im = Image.open(io.BytesIO(base64.b64decode(images[0]["data"]))).convert("RGB")
                im.thumbnail((1100, 1100))
                im.save(f"{OUT}/{name}.jpg", quality=80, optimize=True, progressive=True)
                print("saved", name, im.size)
                return
        except Exception as e:  # noqa: BLE001
            print("retry", name, e)
    print("FAILED", name)


async def main():
    os.makedirs(OUT, exist_ok=True)
    names = sys.argv[1:] or list(PROMPTS)
    for i in range(0, len(names), 4):
        await asyncio.gather(*(one(n, PROMPTS[n]) for n in names[i:i + 4]))


asyncio.run(main())
