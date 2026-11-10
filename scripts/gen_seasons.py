"""Seasonal variants of the Today photos (spring / autumn / winter; the original set is summer).
Usage: python3 gen_seasons.py  -> /app/store_assets/scenes_raw/today_<season>_<time>.jpg  (then run grade_scenes.py)
"""
import asyncio
import base64
import io
import os

from dotenv import load_dotenv
from emergentintegrations.llm.chat import LlmChat, UserMessage
from PIL import Image

load_dotenv("/app/backend/.env")
OUT = "/app/store_assets/scenes_raw"
STYLE = ("Vibrant, rich, warm nature photograph, beautiful natural light, vivid but calming colours, high detail, "
         "peaceful mood, no people, no text, no logos.")
SCENES = {
    "spring": {"morning": "Cherry blossom trees by a misty meadow at sunrise, fresh green grass with dew",
               "afternoon": "A bright spring forest path with new green leaves, bluebells and soft sunlight",
               "evening": "A calm pond at golden spring sunset with blossom branches reflected in the water"},
    "autumn": {"morning": "Misty autumn valley at sunrise with golden and copper trees",
               "afternoon": "A quiet forest in autumn with amber leaves on the ground and warm dappled light",
               "evening": "A still lake at autumn sunset surrounded by orange and red trees, soft fog"},
    "winter": {"morning": "Snowy pine forest at sunrise with soft pink light on fresh snow",
               "afternoon": "A frozen lake under a pale blue winter sky with snow-covered hills",
               "evening": "A cosy snowy cabin landscape at blue-hour dusk with warm glowing windows far away"},
}


async def one(name, prompt):
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"season_{name}", system_message="You create images.")
    chat.with_model("gemini", "gemini-3.1-flash-image-preview").with_params(modalities=["image", "text"])
    for _ in range(2):
        try:
            _, images = await chat.send_message_multimodal_response(UserMessage(text=f"{prompt}. {STYLE}"))
            if images:
                im = Image.open(io.BytesIO(base64.b64decode(images[0]["data"]))).convert("RGB")
                im.thumbnail((1100, 1100))
                im.save(f"{OUT}/{name}.jpg", quality=85)
                print("saved", name)
                return
        except Exception as e:  # noqa: BLE001
            print("retry", name, e)
    print("FAILED", name)


async def main():
    jobs = [(f"today_{s}_{t}", p) for s, times in SCENES.items() for t, p in times.items()]
    for i in range(0, len(jobs), 5):
        await asyncio.gather(*(one(n, p) for n, p in jobs[i:i + 5]))


asyncio.run(main())
