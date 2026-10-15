from fastapi import FastAPI, APIRouter, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
import asyncio
import re
from bson import ObjectId
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import json
import logging
import uuid
import httpx
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Literal
from datetime import datetime, timezone, timedelta

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from emergentintegrations.llm.chat import LlmChat, UserMessage, TextDelta, StreamDone  # noqa: E402
from emergentintegrations.llm.openai import OpenAITextToSpeech  # noqa: E402
from motor.motor_asyncio import AsyncIOMotorGridFSBucket  # noqa: E402

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]
audio_fs = AsyncIOMotorGridFSBucket(db, bucket_name="audio")
EMERGENT_LLM_KEY = os.environ['EMERGENT_LLM_KEY']
EMERGENT_AUTH_URL = "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data"

app = FastAPI()
logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')


@app.get("/health", include_in_schema=False)
@app.head("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}


api_router = APIRouter(prefix="/api")


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


# ---------- Models ----------
class User(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    created_at: str


class SessionExchange(BaseModel):
    session_id: str


class AuthResponse(BaseModel):
    session_token: str
    user: User


Audience = Literal["adult", "kids"]


class SessionCreate(BaseModel):
    kind: Literal["meditation", "breathing", "ai"]
    title: str
    duration_sec: int = Field(ge=1, le=4 * 3600)
    mood: Optional[str] = None
    script_id: Optional[str] = None
    audience: Audience = "adult"


class MeditationSession(BaseModel):
    id: str
    user_id: str
    kind: str
    title: str
    duration_sec: int
    mood: Optional[str] = None
    script_id: Optional[str] = None
    audience: str = "adult"
    completed_at: str


class Stats(BaseModel):
    current_streak: int
    longest_streak: int
    total_minutes: int
    total_sessions: int
    today_done: bool


class GenerateRequest(BaseModel):
    mood: str = Field(min_length=1, max_length=40)
    duration_min: int = Field(ge=1, le=60)
    note: Optional[str] = Field(default=None, max_length=300)
    audience: Audience = "adult"


class Script(BaseModel):
    id: str
    user_id: str
    mood: str
    duration_min: int
    title: str
    content: str
    audience: str = "adult"
    favorite: bool = False
    created_at: str


class FavoriteBody(BaseModel):
    favorite: bool


# ---------- Auth ----------
async def get_current_user(request: Request) -> User:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = auth[7:].strip()
    sess = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not sess:
        raise HTTPException(status_code=401, detail="Invalid session")
    expires = sess["expires_at"]
    if isinstance(expires, str):
        expires = datetime.fromisoformat(expires)
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < now_utc():
        raise HTTPException(status_code=401, detail="Session expired")
    user = await db.users.find_one({"user_id": sess["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return User(**user)


@api_router.post("/auth/session", response_model=AuthResponse)
async def exchange_session(body: SessionExchange):
    async with httpx.AsyncClient(timeout=15) as http:
        r = await http.get(EMERGENT_AUTH_URL, headers={"X-Session-ID": body.session_id})
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid session_id")
    data = r.json()
    email = data["email"]
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one({"user_id": user_id}, {"$set": {"name": data.get("name") or existing["name"], "picture": data.get("picture")}})
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id, "email": email, "name": data.get("name") or email.split("@")[0],
            "picture": data.get("picture"), "created_at": now_utc().isoformat(),
        })
    token = data["session_token"]
    await db.user_sessions.update_one(
        {"session_token": token},
        {"$set": {"session_token": token, "user_id": user_id, "expires_at": now_utc() + timedelta(days=7), "created_at": now_utc()}},
        upsert=True,
    )
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    return AuthResponse(session_token=token, user=User(**user))


@api_router.get("/auth/me", response_model=User)
async def me(request: Request):
    return await get_current_user(request)


@api_router.post("/auth/logout")
async def logout(request: Request):
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        await db.user_sessions.delete_one({"session_token": auth[7:].strip()})
    return {"ok": True}


# ---------- Sessions & Stats ----------
@api_router.post("/sessions", response_model=MeditationSession)
async def create_session(body: SessionCreate, request: Request):
    user = await get_current_user(request)
    doc = MeditationSession(id=uuid.uuid4().hex, user_id=user.user_id, completed_at=now_utc().isoformat(), **body.model_dump())
    await db.med_sessions.insert_one(doc.model_dump())
    return doc


@api_router.get("/sessions", response_model=List[MeditationSession])
async def list_sessions(request: Request):
    user = await get_current_user(request)
    docs = await db.med_sessions.find({"user_id": user.user_id}, {"_id": 0}).sort("completed_at", -1).to_list(200)
    return [MeditationSession(**d) for d in docs]


def compute_streaks(days: set, today) -> tuple:
    current = 0
    d = today if today in days else today - timedelta(days=1)
    while d in days:
        current += 1
        d -= timedelta(days=1)
    longest, run, prev = 0, 0, None
    for day in sorted(days):
        run = run + 1 if prev and (day - prev).days == 1 else 1
        longest = max(longest, run)
        prev = day
    return current, longest


@api_router.get("/stats", response_model=Stats)
async def stats(request: Request, tz_offset_min: int = 0):
    """tz_offset_min: minutes to add to UTC to get user's local time."""
    user = await get_current_user(request)
    docs = await db.med_sessions.find({"user_id": user.user_id}, {"_id": 0, "duration_sec": 1, "completed_at": 1}).to_list(5000)
    offset = timedelta(minutes=tz_offset_min)
    days = {(datetime.fromisoformat(d["completed_at"]) + offset).date() for d in docs}
    today = (now_utc() + offset).date()
    current, longest = compute_streaks(days, today)
    total_sec = sum(d["duration_sec"] for d in docs)
    return Stats(current_streak=current, longest_streak=longest, total_minutes=round(total_sec / 60),
                 total_sessions=len(docs), today_done=today in days)


# ---------- AI meditation scripts ----------
SYSTEM_PROMPT = (
    "You are a warm, grounded meditation guide. Write a guided meditation script the listener reads slowly "
    "while a timer runs. Output format: first line is a short evocative title (max 6 words, no quotes, no prefix). "
    "Then a blank line. Then the script in short calm paragraphs (2-3 sentences each). Use plain text only, "
    "no markdown, no headings, no bullet points, no emojis. Include breath cues and gentle pauses written as '...'. "
    "Length: roughly 90 words per minute of requested duration, capped at 700 words."
)

KIDS_PROMPT = (
    "You are a gentle, playful storyteller who helps children aged 4 to 10 feel calm. Write a short calming "
    "story-meditation spoken directly to the child ('you'). Use simple words and short sentences, a friendly animal "
    "or nature guide, soft imagination, and 2 or 3 easy breathing moments (like 'smell the flower... now blow out "
    "the candle...'). Nothing scary, sad or exciting. End softly and kindly. Output format: first line is a short "
    "story title (max 6 words, no quotes, no prefix). Then a blank line. Then short paragraphs. Plain text only, "
    "no markdown, no headings, no emojis. Use '...' for gentle pauses. "
    "Length: roughly 80 words per minute of requested duration, capped at 600 words."
)


@api_router.post("/meditations/generate")
async def generate_script(body: GenerateRequest, request: Request):
    user = await get_current_user(request)
    script_id = uuid.uuid4().hex
    kids = body.audience == "kids"
    if kids:
        prompt = f"Story theme / how the child feels: {body.mood}. Duration: {body.duration_min} minutes."
        if body.note:
            prompt += f" The child's name or favourite thing (weave it in gently): {body.note}"
    else:
        prompt = f"Mood right now: {body.mood}. Duration: {body.duration_min} minutes."
        if body.note:
            prompt += f" What's on my mind: {body.note}"

    chat = LlmChat(api_key=EMERGENT_LLM_KEY, session_id=f"med_{script_id}",
                   system_message=KIDS_PROMPT if kids else SYSTEM_PROMPT) \
        .with_model("anthropic", "claude-sonnet-5-5")

    async def event_gen():
        parts: List[str] = []
        try:
            async for ev in chat.stream_message(UserMessage(text=prompt)):
                if isinstance(ev, TextDelta):
                    parts.append(ev.content)
                    yield f"data: {json.dumps({'type': 'delta', 'text': ev.content})}\n\n"
                elif isinstance(ev, StreamDone):
                    break
            full = "".join(parts).strip()
            lines = full.split("\n", 1)
            title = lines[0].strip()[:80] or f"{body.mood.title()} meditation"
            content = lines[1].strip() if len(lines) > 1 else full
            doc = Script(id=script_id, user_id=user.user_id, mood=body.mood, duration_min=body.duration_min,
                         title=title, content=content, audience=body.audience, created_at=now_utc().isoformat())
            await db.scripts.insert_one(doc.model_dump())
            yield f"data: {json.dumps({'type': 'done', 'script': doc.model_dump()})}\n\n"
        except Exception as e:  # noqa: BLE001
            logger.exception("generation failed")
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)[:200]})}\n\n"

    return StreamingResponse(event_gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@api_router.get("/meditations", response_model=List[Script])
async def list_scripts(request: Request, audience: Optional[Audience] = None, favorite: Optional[bool] = None):
    user = await get_current_user(request)
    q: dict = {"user_id": user.user_id}
    if audience == "kids":
        q["audience"] = "kids"
    elif audience == "adult":
        q["audience"] = {"$ne": "kids"}
    if favorite is not None:
        q["favorite"] = True if favorite else {"$ne": True}
    docs = await db.scripts.find(q, {"_id": 0}).sort("created_at", -1).to_list(100)
    return [Script(**d) for d in docs]


@api_router.patch("/meditations/{script_id}/favorite", response_model=Script)
async def set_favorite(script_id: str, body: FavoriteBody, request: Request):
    user = await get_current_user(request)
    res = await db.scripts.update_one({"id": script_id, "user_id": user.user_id}, {"$set": {"favorite": body.favorite}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    doc = await db.scripts.find_one({"id": script_id}, {"_id": 0})
    return Script(**doc)


@api_router.get("/meditations/{script_id}", response_model=Script)
async def get_script(script_id: str, request: Request):
    user = await get_current_user(request)
    doc = await db.scripts.find_one({"id": script_id, "user_id": user.user_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    return Script(**doc)


# ---------- Voice narration (OpenAI TTS) ----------
TTS_MODEL = "gpt-4o-mini-tts"
TTS_VOICE = "coral"
TTS_INSTRUCTIONS = (
    "You are a gentle female meditation guide. Speak slowly, softly and warmly, with a calm, "
    "soothing, unhurried tone. Leave long, relaxed pauses at every '...' and between paragraphs. "
    "Never sound energetic or salesy."
)
TTS_KIDS_INSTRUCTIONS = (
    "You are a gentle, warm female storyteller reading a calming story to a young child at bedtime. Speak softly "
    "and slowly with a light, playful, smiling tone and gentle wonder in your voice. Pause at every '...'. "
    "Never loud, rushed or overexcited."
)
TTS_FALLBACK = ("tts-1", "shimmer")
tts_locks: dict = {}


def clean_for_tts(text: str) -> str:
    text = re.sub(r"https?://\S+", "", text)
    text = re.sub(r"[*_#>~|`]", "", text)
    return re.sub(r"[ \t]+", " ", text).strip()


def chunk_text(text: str, limit: int = 3000) -> List[str]:
    chunks, cur = [], ""
    for para in text.split("\n\n"):
        para = para.strip()
        if not para:
            continue
        if cur and len(cur) + len(para) + 2 > limit:
            chunks.append(cur)
            cur = ""
        cur = f"{cur}\n\n{para}" if cur else para[:limit]
    if cur:
        chunks.append(cur)
    return chunks


async def synthesize(text: str, instructions: str) -> bytes:
    tts = OpenAITextToSpeech(api_key=EMERGENT_LLM_KEY)
    out = []
    for chunk in chunk_text(text):
        try:
            audio = await asyncio.wait_for(
                tts.generate_speech(text=chunk, model=TTS_MODEL, voice=TTS_VOICE,
                                    instructions=instructions, response_format="mp3"), timeout=120)
        except Exception:  # noqa: BLE001
            logger.exception("primary TTS failed, using fallback")
            audio = await asyncio.wait_for(
                tts.generate_speech(text=chunk, model=TTS_FALLBACK[0], voice=TTS_FALLBACK[1],
                                    speed=0.9, response_format="mp3"), timeout=120)
        out.append(audio)
    return b"".join(out)


@api_router.post("/meditations/{script_id}/audio")
async def script_audio(script_id: str, request: Request):
    user = await get_current_user(request)
    doc = await db.scripts.find_one({"id": script_id, "user_id": user.user_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    lock = tts_locks.setdefault(script_id, asyncio.Lock())
    async with lock:
        doc = await db.scripts.find_one({"id": script_id}, {"_id": 0, "audio_file_id": 1, "title": 1, "content": 1, "audience": 1})
        if not doc.get("audio_file_id"):
            instructions = TTS_KIDS_INSTRUCTIONS if doc.get("audience") == "kids" else TTS_INSTRUCTIONS
            try:
                audio = await synthesize(clean_for_tts(f"{doc['title']}.\n\n{doc['content']}"), instructions)
            except Exception:  # noqa: BLE001
                logger.exception("TTS failed for %s", script_id)
                raise HTTPException(status_code=502, detail="Voice generation failed")
            file_id = await audio_fs.upload_from_stream(f"{script_id}.mp3", audio)
            await db.scripts.update_one({"id": script_id}, {"$set": {"audio_file_id": str(file_id)}})
    tts_locks.pop(script_id, None)
    return {"url": f"/api/audio/{script_id}.mp3"}


@api_router.get("/audio/{script_id}.mp3")
async def get_audio(script_id: str):
    doc = await db.scripts.find_one({"id": script_id}, {"_id": 0, "audio_file_id": 1})
    if not doc or not doc.get("audio_file_id"):
        raise HTTPException(status_code=404, detail="Audio not found")
    stream = await audio_fs.open_download_stream(ObjectId(doc["audio_file_id"]))
    data = await stream.read()
    return Response(content=data, media_type="audio/mpeg", headers={"Cache-Control": "public, max-age=31536000"})


@api_router.get("/")
async def root():
    return {"message": "Stillwater API"}


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    await db.users.create_index("email", unique=True)
    await db.users.create_index("user_id", unique=True)
    await db.user_sessions.create_index("session_token", unique=True)
    await db.user_sessions.create_index("user_id")
    await db.user_sessions.create_index("expires_at", expireAfterSeconds=0)
    await db.med_sessions.create_index([("user_id", 1), ("completed_at", -1)])
    await db.scripts.create_index("id", unique=True)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
