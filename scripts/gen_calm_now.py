"""One-off: records the Calm Now narration clips into the app bundle (offline, instant).
Run from /app/backend:  python3 /app/scripts/gen_calm_now.py
"""
import asyncio
import io
import os
import sys

sys.path.insert(0, "/app/backend")
import server  # noqa: E402

OUT = "/app/frontend/assets/sounds/calm"
INSTR = (
    "Voice: a warm, steady, grounded voice, low and soft, like a calm friend kneeling beside you during a hard moment. "
    "Pace: slow and even, but not sleepy. Tone: reassuring, kind, unhurried. Never whispery, never bright or excited."
)
CLIPS = {
    "little_say": "Get down low, at their eye level... Soften your voice... Say: I'm right here... You're safe... "
                  "Big feelings are okay... I'm staying with you.",
    "big_say": "Get down to their level... Keep your voice quiet and slow... Say: You're really upset... That makes sense... "
               "I'm here, and we'll figure it out together... Do you want a hug, or a little space?",
    "breathe_intro": "Now, let's breathe together.",
    "little_in": "Smell the flower.",
    "little_out": "Blow out the candle.",
    "big_in": "Breathe in slowly.",
    "big_out": "And slowly out.",
    "parent": "Now, this part is for you... Drop your shoulders... Unclench your jaw... Feel your feet on the floor... "
              "This is a moment, not a measure of you... Their storm doesn't have to become yours... "
              "You are the calm harbor... You're doing better than you think.",
}


async def main():
    server.PAUSE_PHRASE, server.PAUSE_PARAGRAPH, server.LEAD_IN = 0.9, 0.9, 0.2
    os.makedirs(OUT, exist_ok=True)
    for name, text in CLIPS.items():
        mp3 = await server.synthesize_eleven(text, "natasha", False)  # same real voice as the app default
        with open(f"{OUT}/{name}.mp3", "wb") as f:
            f.write(mp3)
        secs = len(mp3) * 8 / 64000  # 64 kbps
        print(f"{name}: {len(mp3)//1024} KB, ~{secs:.1f}s")


asyncio.run(main())
