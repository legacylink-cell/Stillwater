from fastapi import FastAPI, APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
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

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]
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


class SessionCreate(BaseModel):
    kind: Literal["meditation", "breathing", "ai"]
    title: str
    duration_sec: int = Field(ge=1, le=4 * 3600)
    mood: Optional[str] = None
    script_id: Optional[str] = None


class MeditationSession(BaseModel):
    id: str
    user_id: str
    kind: str
    title: str
    duration_sec: int
    mood: Optional[str] = None
    script_id: Optional[str] = None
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


class Script(BaseModel):
    id: str
    user_id: str
    mood: str
    duration_min: int
    title: str
    content: str
    created_at: str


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


@api_router.post("/meditations/generate")
async def generate_script(body: GenerateRequest, request: Request):
    user = await get_current_user(request)
    script_id = uuid.uuid4().hex
    prompt = f"Mood right now: {body.mood}. Duration: {body.duration_min} minutes."
    if body.note:
        prompt += f" What's on my mind: {body.note}"

    chat = LlmChat(api_key=EMERGENT_LLM_KEY, session_id=f"med_{script_id}", system_message=SYSTEM_PROMPT) \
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
                         title=title, content=content, created_at=now_utc().isoformat())
            await db.scripts.insert_one(doc.model_dump())
            yield f"data: {json.dumps({'type': 'done', 'script': doc.model_dump()})}\n\n"
        except Exception as e:  # noqa: BLE001
            logger.exception("generation failed")
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)[:200]})}\n\n"

    return StreamingResponse(event_gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@api_router.get("/meditations/{script_id}", response_model=Script)
async def get_script(script_id: str, request: Request):
    user = await get_current_user(request)
    doc = await db.scripts.find_one({"id": script_id, "user_id": user.user_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    return Script(**doc)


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
