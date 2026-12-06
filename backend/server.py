from fastapi import FastAPI, APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse, HTMLResponse, StreamingResponse
import asyncio
import hashlib
import hmac
import random
import re
import secrets
import time
import bcrypt
import jwt
import lameenc
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError, OperationFailure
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
APPLE_AUDIENCES = [a.strip() for a in os.environ["APPLE_AUDIENCES"].split(",") if a.strip()]
apple_jwks = jwt.PyJWKClient("https://appleid.apple.com/auth/keys", cache_keys=True)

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
    email: Optional[str] = None
    name: str
    picture: Optional[str] = None
    created_at: str
    apple_linked: bool = False
    has_about: bool = False
    promo_premium_until: Optional[str] = None  # ISO time; Premium from a promo code until then
    is_admin: bool = False


# Accounts that can open the promo code dashboard. Only Sign in with Apple accounts qualify (Apple verifies the
# email), so nobody can claim admin by registering one of these emails with a password.
# Extra admins can be added with ADMIN_EMAILS="a@x.com,b@y.com" (added to, not replacing, the owner).
OWNER_EMAILS = {"6zj69hgnjs@privaterelay.appleid.com"}
ADMIN_EMAILS = OWNER_EMAILS | {e.strip().lower() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()}


def is_admin_doc(doc: dict) -> bool:
    return bool(doc.get("apple_sub")) and (doc.get("email") or "").lower() in ADMIN_EMAILS


def to_user(doc: dict) -> User:
    doc = {k: v for k, v in doc.items() if k != "is_admin"}
    return User(**doc, apple_linked=bool(doc.get("apple_sub")), has_about=bool(doc.get("about")), is_admin=is_admin_doc(doc))


class DeleteAccountBody(BaseModel):
    apple_authorization_code: Optional[str] = Field(default=None, max_length=2000)


class RegisterBody(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=8, max_length=200)


class LoginBody(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=200)


class AppleBody(BaseModel):
    identity_token: str
    full_name: Optional[str] = Field(default=None, max_length=120)
    email: Optional[str] = Field(default=None, max_length=200)


class AuthResponse(BaseModel):
    session_token: str
    user: User


Audience = Literal["adult", "kids"]


class SessionCreate(BaseModel):
    kind: Literal["meditation", "breathing", "ai", "brainwave"]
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
    free_try: bool = False  # client sets it for non-subscribers; server enforces FREE_TRIES
    continue_from: Optional[str] = Field(default=None, max_length=64)  # kids story series: write the next chapter
    story_style: Optional[Literal["surprise", "mystery", "funny", "magical", "adventure", "cozy"]] = None  # kids only


FREE_TRIES = 3        # AI meditations a free user can try (lifetime)
MONTHLY_CAP = 30      # fair use: new AI meditations/stories per calendar month (UTC)
REVENUECAT_SECRET_API_KEY = os.environ.get("REVENUECAT_SECRET_API_KEY", "")
RC_ENTITLEMENT = "pro"
_premium_cache: dict = {}  # user_id -> (expires_at_monotonic, is_premium)


async def has_premium(uid: str) -> Optional[bool]:
    """Ask RevenueCat whether this user has an active 'pro' entitlement.
    Returns None when the server can't tell (no key / RevenueCat unreachable)."""
    if await promo_active(uid):
        return True
    if not REVENUECAT_SECRET_API_KEY:
        return None
    hit = _premium_cache.get(uid)
    if hit and hit[0] > time.monotonic():
        return hit[1]
    try:
        async with httpx.AsyncClient(timeout=6) as client:
            r = await client.get(f"https://api.revenuecat.com/v1/subscribers/{uid}",
                                 headers={"Authorization": f"Bearer {REVENUECAT_SECRET_API_KEY}"})
        r.raise_for_status()
        ent = (r.json().get("subscriber", {}).get("entitlements") or {}).get(RC_ENTITLEMENT)
        exp = ent and ent.get("expires_date")
        active = bool(ent) and (not exp or datetime.fromisoformat(exp.replace("Z", "+00:00")) > now_utc())
    except Exception as e:  # noqa: BLE001
        logger.warning("RevenueCat premium check failed for %s: %s", uid, e)
        return None
    _premium_cache[uid] = (time.monotonic() + (300 if active else 30), active)
    return active


# ---------- Promo codes: free Premium for a set number of days ----------
# Edit this list to add codes; it is synced into the database on startup (uses are kept).
PROMO_CODES = [
    {"code": "STILLWATER30", "days": 30, "max_uses": 500},
    {"code": "FRIENDS90", "days": 90, "max_uses": 100},
    {"code": "VIPYEAR", "days": 365, "max_uses": 20},
    {"code": "FAMILY2026", "days": 36500, "max_uses": 10000},  # family: Premium for life
]


async def promo_active(uid: str) -> bool:
    doc = await db.users.find_one({"user_id": uid}, {"_id": 0, "promo_premium_until": 1})
    until = doc and doc.get("promo_premium_until")
    return bool(until) and datetime.fromisoformat(until) > now_utc()


class PromoBody(BaseModel):
    code: str = Field(min_length=3, max_length=40)


@api_router.post("/promo/redeem")
async def redeem_promo(body: PromoBody, request: Request):
    user = await get_current_user(request)
    code = re.sub(r"\s+", "", body.code).upper()
    promo = await db.promo_codes.find_one({"code": code, "active": True}, {"_id": 0})
    if not promo:
        raise HTTPException(404, "That code isn't valid. Check the spelling and try again.")
    if await db.promo_redemptions.find_one({"code": code, "user_id": user.user_id}):
        raise HTTPException(409, "You've already used this code.")
    # Reserve a use atomically so a code can't go over its limit.
    res = await db.promo_codes.update_one({"code": code, "active": True, "uses": {"$lt": promo["max_uses"]}}, {"$inc": {"uses": 1}})
    if res.modified_count == 0:
        raise HTTPException(410, "This code has reached its limit.")
    doc = await db.users.find_one({"user_id": user.user_id}, {"_id": 0, "promo_premium_until": 1})
    cur = doc and doc.get("promo_premium_until")
    start = max(now_utc(), datetime.fromisoformat(cur)) if cur else now_utc()
    until = (start + timedelta(days=promo["days"])).isoformat()
    await db.users.update_one({"user_id": user.user_id}, {"$set": {"promo_premium_until": until}})
    await db.promo_redemptions.insert_one({"code": code, "user_id": user.user_id, "redeemed_at": now_utc().isoformat(), "until": until})
    return {"premium_until": until, "days": promo["days"]}


# ---------- Promo code dashboard (admins only) ----------
async def require_admin(request: Request) -> User:
    user = await get_current_user(request)
    if not user.is_admin:
        raise HTTPException(403, "Not allowed")
    return user


class PromoCreate(BaseModel):
    code: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9_\- ]+$")
    days: int = Field(ge=1, le=36500)
    max_uses: int = Field(ge=1, le=1000000)


class PromoPatch(BaseModel):
    active: Optional[bool] = None
    days: Optional[int] = Field(default=None, ge=1, le=36500)
    max_uses: Optional[int] = Field(default=None, ge=1, le=1000000)


class RevokeBody(BaseModel):
    user_id: str


@api_router.get("/admin/promo")
async def admin_list_promo(request: Request):
    await require_admin(request)
    codes = await db.promo_codes.find({}, {"_id": 0}).sort("code", 1).to_list(500)
    reds = await db.promo_redemptions.find({}, {"_id": 0}).sort("redeemed_at", -1).to_list(5000)
    users = {u["user_id"]: u for u in await db.users.find({"user_id": {"$in": list({r["user_id"] for r in reds})}},
                                                              {"_id": 0, "user_id": 1, "email": 1, "name": 1, "promo_premium_until": 1}).to_list(5000)}
    now = now_utc()
    for c in codes:
        c["redemptions"] = []
        for r in reds:
            if r["code"] != c["code"]:
                continue
            u = users.get(r["user_id"], {})
            until = u.get("promo_premium_until")
            c["redemptions"].append({
                "user_id": r["user_id"], "name": u.get("name") or "Deleted account", "email": u.get("email"),
                "redeemed_at": r["redeemed_at"], "revoked": bool(r.get("revoked")),
                "active": bool(until) and datetime.fromisoformat(until) > now and not r.get("revoked"),
            })
    return codes


@api_router.post("/admin/promo", status_code=201)
async def admin_create_promo(body: PromoCreate, request: Request):
    await require_admin(request)
    code = re.sub(r"\s+", "", body.code).upper()
    if await db.promo_codes.find_one({"code": code}):
        raise HTTPException(409, "That code already exists.")
    doc = {"code": code, "days": body.days, "max_uses": body.max_uses, "uses": 0, "active": True, "created_at": now_utc().isoformat()}
    await db.promo_codes.insert_one(dict(doc))
    return doc


@api_router.patch("/admin/promo/{code}")
async def admin_update_promo(code: str, body: PromoPatch, request: Request):
    await require_admin(request)
    upd = {k: v for k, v in body.model_dump().items() if v is not None}
    if not upd:
        raise HTTPException(400, "Nothing to change")
    res = await db.promo_codes.update_one({"code": code.upper()}, {"$set": upd})
    if res.matched_count == 0:
        raise HTTPException(404, "Code not found")
    return await db.promo_codes.find_one({"code": code.upper()}, {"_id": 0})


@api_router.post("/admin/promo/revoke")
async def admin_revoke_promo(body: RevokeBody, request: Request):
    """Removes someone's promo Premium (App Store subscriptions are untouched)."""
    await require_admin(request)
    res = await db.users.update_one({"user_id": body.user_id}, {"$unset": {"promo_premium_until": ""}})
    if res.matched_count == 0:
        raise HTTPException(404, "User not found")
    await db.promo_redemptions.update_many({"user_id": body.user_id}, {"$set": {"revoked": True}})
    _premium_cache.pop(body.user_id, None)
    return {"ok": True}


# ---------- Owner web page (/api/owner): private Users page, opened in a browser with the owner password ----------
OWNER_COOKIE = "owner_session"
OWNER_SESSION_HOURS = 12
OWNER_MAX_FAILURES = 10  # wrong passwords (from anywhere) before a 15-minute lock
OWNER_PAGE = Path(__file__).parent / "owner_page.html"


class OwnerLoginBody(BaseModel):
    password: str = Field(min_length=1, max_length=1024)


def _owner_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _same_origin(request: Request):
    # The page is only ever used from its own address; refuse requests sent from any other website.
    # Browsers mark their own requests with Sec-Fetch-Site; behind the live proxy the Host header can differ from
    # the address in the browser, so the Origin is checked against both Host and X-Forwarded-Host.
    site = request.headers.get("sec-fetch-site")
    if site in ("same-origin", "none"):
        return
    origin = request.headers.get("origin")
    if not origin and not site:
        return
    hosts = {request.headers.get("host", ""), *request.headers.get("x-forwarded-host", "").split(",")}
    if not origin or origin.split("://", 1)[-1].strip() not in {h.strip() for h in hosts if h}:
        raise HTTPException(status_code=403, detail="Please open this page from its own link.")


# Accounts left out of the Users report: test/demo emails, the owner's own accounts, and anyone hidden by hand.
TEST_EMAIL_DOMAINS = {"example.com", "test.com", "stillwater.test", "stillwater.app"}


def _test_reason(u: dict) -> Optional[str]:
    if u.get("report_hidden"):
        return "Hidden by you"
    if is_admin_doc(u):
        return "Your account"
    email = (u.get("email") or "").lower()
    local, _, domain = email.partition("@")
    if u.get("user_id", "").startswith("user_test") or domain in TEST_EMAIL_DOMAINS or domain.endswith((".test", ".invalid")) \
            or local.startswith("test"):
        return "Test account"
    return None


async def require_owner(request: Request):
    _same_origin(request)
    token = request.cookies.get(OWNER_COOKIE)
    row = await db.owner_sessions.find_one({"token_hash": _owner_hash(token)}) if token else None
    if not row or row["expires_at"].replace(tzinfo=timezone.utc) <= now_utc():
        raise HTTPException(status_code=401, detail="Please sign in")


@api_router.get("/owner", response_class=HTMLResponse)
async def owner_page():
    return HTMLResponse(OWNER_PAGE.read_text(), headers={"Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow",
                                                        "X-Frame-Options": "DENY"})


@api_router.post("/owner/login")
async def owner_login(body: OwnerLoginBody, request: Request):
    _same_origin(request)
    expected = os.environ.get("OWNER_DASHBOARD_PASSWORD", "")
    if not expected:
        raise HTTPException(status_code=503, detail="The owner password hasn't been set yet.")
    t = now_utc()
    lock = await db.owner_login_limits.find_one({"key": "owner"})
    if lock and lock.get("blocked_until") and lock["blocked_until"].replace(tzinfo=timezone.utc) > t:
        raise HTTPException(status_code=429, detail="Too many wrong passwords. Try again in 15 minutes.")
    if not hmac.compare_digest(body.password.encode(), expected.encode()):
        if lock and lock.get("window_end") and lock["window_end"].replace(tzinfo=timezone.utc) <= t:
            await db.owner_login_limits.delete_one({"key": "owner"})
        row = await db.owner_login_limits.find_one_and_update(
            {"key": "owner"}, {"$inc": {"failures": 1}, "$setOnInsert": {"window_end": t + timedelta(minutes=15)}},
            upsert=True, return_document=ReturnDocument.AFTER)
        if row["failures"] >= OWNER_MAX_FAILURES:
            await db.owner_login_limits.update_one({"key": "owner"}, {"$set": {"blocked_until": t + timedelta(minutes=15), "failures": 0,
                                                                              "window_end": t + timedelta(minutes=15)}})
        raise HTTPException(status_code=401, detail="That password isn't right.")
    await db.owner_login_limits.delete_one({"key": "owner"})
    raw = secrets.token_urlsafe(32)
    await db.owner_sessions.insert_one({"token_hash": _owner_hash(raw), "created_at": t,
                                        "expires_at": t + timedelta(hours=OWNER_SESSION_HOURS)})
    resp = Response(content='{"ok":true}', media_type="application/json", headers={"Cache-Control": "no-store"})
    resp.set_cookie(OWNER_COOKIE, raw, max_age=OWNER_SESSION_HOURS * 3600, httponly=True, secure=True,
                    samesite="strict", path="/api/owner")
    return resp


@api_router.post("/owner/logout")
async def owner_logout(request: Request):
    _same_origin(request)
    token = request.cookies.get(OWNER_COOKIE)
    if token:
        await db.owner_sessions.delete_one({"token_hash": _owner_hash(token)})
    resp = Response(content='{"ok":true}', media_type="application/json")
    resp.delete_cookie(OWNER_COOKIE, path="/api/owner")
    return resp


@api_router.get("/owner/users")
async def owner_users(request: Request):
    """Headline numbers plus a simple list (name, email, sign-up, last active, Premium).
    Never returns About me answers, notes, check-ins or kids' details."""
    await require_owner(request)
    users = await db.users.find({}, {"_id": 0, "user_id": 1, "name": 1, "email": 1, "created_at": 1, "last_active": 1,
                                     "apple_sub": 1, "promo_premium_until": 1, "report_hidden": 1}).sort("created_at", -1).to_list(5000)
    left_out = []
    for u in users:
        reason = _test_reason(u)
        if reason:
            left_out.append({"user_id": u["user_id"], "name": u.get("name") or "", "email": u.get("email"), "reason": reason,
                             "can_unhide": reason == "Hidden by you"})
    out_ids = {x["user_id"] for x in left_out}
    users = [u for u in users if u["user_id"] not in out_ids]
    # Accounts from before "last active" was recorded: use their latest sign-in, session or check-in instead.
    latest: dict = {}
    for coll, field in ((db.user_sessions, "created_at"), (db.med_sessions, "completed_at"), (db.checkins, "created_at"), (db.scripts, "created_at")):
        async for row in coll.aggregate([{"$group": {"_id": "$user_id", "at": {"$max": f"${field}"}}}]):
            at = row["at"].isoformat() if isinstance(row["at"], datetime) else row["at"]
            if at and at > latest.get(row["_id"], ""):
                latest[row["_id"]] = at
    now = now_utc()
    sem = asyncio.Semaphore(8)

    async def premium(u: dict) -> str:
        until = u.get("promo_premium_until")
        if until and datetime.fromisoformat(until) > now:
            return "promo"
        async with sem:
            p = await has_premium(u["user_id"])
        return "subscription" if p else ("free" if p is False else "unknown")

    plans = await asyncio.gather(*(premium(u) for u in users))
    rows = []
    for u, plan in zip(users, plans):
        last = max(filter(None, [u.get("last_active"), latest.get(u["user_id"])]), default=None)
        rows.append({"user_id": u["user_id"], "name": u.get("name") or "", "email": u.get("email"),
                     "signed_in_with": "Apple" if u.get("apple_sub") else "Email",
                     "created_at": u.get("created_at"), "last_active": last, "plan": plan})

    def since(days: int, key: str) -> int:
        cut = (now - timedelta(days=days)).isoformat()
        return sum(1 for r in rows if r[key] and r[key] >= cut)

    week = (now - timedelta(days=7)).isoformat()
    for r in rows:
        r["active_7d"] = bool(r["last_active"]) and r["last_active"] >= week

    return {
        "total": len(rows), "new_7d": since(7, "created_at"), "active_7d": since(7, "last_active"), "active_30d": since(30, "last_active"),
        "subscribers": sum(r["plan"] == "subscription" for r in rows), "promo": sum(r["plan"] == "promo" for r in rows),
        "users": rows, "left_out": left_out,
    }


class OwnerHideBody(BaseModel):
    hidden: bool


@api_router.post("/owner/users/{user_id}/hide")
async def owner_hide_user(user_id: str, body: OwnerHideBody, request: Request):
    """Leave an account out of the Users report (or bring it back). Nothing is deleted."""
    await require_owner(request)
    res = await db.users.update_one({"user_id": user_id}, {"$set": {"report_hidden": body.hidden}})
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="User not found")
    return {"ok": True}


def month_start() -> datetime:
    n = now_utc()
    return n.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


async def usage_for(uid: str) -> dict:
    start = month_start()
    nxt = (start + timedelta(days=32)).replace(day=1)
    return {
        "free_tries_used": await db.scripts.count_documents({"user_id": uid, "free_try": True}),
        "free_tries_limit": FREE_TRIES,
        "month_used": await db.scripts.count_documents({"user_id": uid, "created_at": {"$gte": start.isoformat()}}),
        "month_limit": MONTHLY_CAP,
        "resets_on": nxt.date().isoformat(),
    }


class Script(BaseModel):
    id: str
    user_id: str
    mood: str
    duration_min: int
    title: str
    content: str
    audience: str = "adult"
    favorite: bool = False
    free_try: bool = False
    created_at: str
    series_id: Optional[str] = None  # kids story series (id of chapter 1)
    chapter: Optional[int] = None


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
    # Remember when the person last used the app (at most one write every 15 minutes) for the owner's Users page.
    last = user.get("last_active")
    if not last or datetime.fromisoformat(last) < now_utc() - timedelta(minutes=15):
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"last_active": now_utc().isoformat()}})
    return to_user(user)


EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
login_failures: dict = {}  # email -> [count, first_failure_ts]; simple brute-force guard


def norm_email(e: str) -> str:
    return e.strip().lower()


async def new_auth_session(user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    await db.user_sessions.insert_one({
        "session_token": token, "user_id": user_id,
        "expires_at": now_utc() + timedelta(days=30), "created_at": now_utc(),
    })
    return token


async def auth_response(user_id: str) -> AuthResponse:
    token = await new_auth_session(user_id)
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0, "password_hash": 0})
    return AuthResponse(session_token=token, user=to_user(user))


@api_router.post("/auth/register", response_model=AuthResponse, status_code=201)
async def register(body: RegisterBody):
    email = norm_email(body.email)
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail="Please enter a valid email address")
    if await db.users.find_one({"email": email}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    if email.endswith("@privaterelay.appleid.com") or email in ADMIN_EMAILS:
        # Apple relay / team emails belong to Sign in with Apple only.
        raise HTTPException(status_code=409, detail="Please use Sign in with Apple for this email")
    user_id = f"user_{uuid.uuid4().hex[:12]}"
    pw_hash = bcrypt.hashpw(body.password.encode(), bcrypt.gensalt()).decode()
    try:
        await db.users.insert_one({
            "user_id": user_id, "email": email, "name": body.name.strip(), "picture": None,
            "password_hash": pw_hash, "auth_provider": "password", "created_at": now_utc().isoformat(),
        })
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    return await auth_response(user_id)


@api_router.post("/auth/login", response_model=AuthResponse)
async def login(body: LoginBody):
    email = norm_email(body.email)
    count, first = login_failures.get(email, [0, 0.0])
    if count >= 5 and time.time() - first < 15 * 60:
        raise HTTPException(status_code=429, detail="Too many attempts. Please try again in 15 minutes.")
    user = await db.users.find_one({"email": email}, {"_id": 0})
    ok = bool(user and user.get("password_hash")) and bcrypt.checkpw(body.password.encode(), user["password_hash"].encode())
    if not ok:
        login_failures[email] = [count + 1, first if count and time.time() - first < 15 * 60 else time.time()]
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    login_failures.pop(email, None)
    return await auth_response(user["user_id"])


@api_router.post("/auth/apple", response_model=AuthResponse)
async def apple_login(body: AppleBody):
    try:
        key = apple_jwks.get_signing_key_from_jwt(body.identity_token).key
        claims = jwt.decode(body.identity_token, key, algorithms=["RS256"], audience=APPLE_AUDIENCES,
                            issuer="https://appleid.apple.com", options={"require": ["sub", "exp", "aud", "iss"]})
    except Exception:  # noqa: BLE001
        logger.exception("apple token verification failed")
        raise HTTPException(status_code=401, detail="Apple sign-in could not be verified")
    sub = claims["sub"]
    token_email = claims.get("email")
    verified = str(claims.get("email_verified", "")).lower() == "true"
    user = await db.users.find_one({"apple_sub": sub}, {"_id": 0})
    if not user and token_email and verified:  # link to an existing email account
        user = await db.users.find_one({"email": norm_email(token_email)}, {"_id": 0})
        if user:
            upd: dict = {"$set": {"apple_sub": sub}}
            if norm_email(token_email) in ADMIN_EMAILS:
                upd["$unset"] = {"password_hash": ""}  # team accounts: Apple sign-in only
            await db.users.update_one({"user_id": user["user_id"]}, upd)
    if not user:
        email = norm_email(token_email or body.email) if (token_email or body.email) else None
        if email and await db.users.find_one({"email": email}, {"_id": 1}):
            email = None  # unverified collision: don't attach someone else's email
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        doc = {"user_id": user_id, "apple_sub": sub, "name": (body.full_name or "").strip() or "Friend",
               "picture": None, "auth_provider": "apple", "created_at": now_utc().isoformat()}
        if email:
            doc["email"] = email
        await db.users.insert_one(doc)
        return await auth_response(user_id)
    return await auth_response(user["user_id"])


@api_router.get("/auth/me", response_model=User)
async def me(request: Request):
    return await get_current_user(request)


@api_router.post("/auth/logout")
async def logout(request: Request):
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        await db.user_sessions.delete_one({"session_token": auth[7:].strip()})
    return {"ok": True}


async def revoke_apple(code: str) -> bool:
    """Revoke Sign in with Apple tokens (Apple 5.1.1(v)). Needs the Apple key env vars; skipped otherwise."""
    team, key_id, p8 = (os.environ.get(k) for k in ("APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"))
    if not (team and key_id and p8):
        logger.warning("Apple revoke skipped: APPLE_TEAM_ID / APPLE_KEY_ID / APPLE_PRIVATE_KEY not set")
        return False
    client_id = APPLE_AUDIENCES[0]
    secret = jwt.encode(
        {"iss": team, "iat": int(time.time()), "exp": int(time.time()) + 300, "aud": "https://appleid.apple.com", "sub": client_id},
        p8.replace("\\n", "\n"), algorithm="ES256", headers={"kid": key_id})
    async with httpx.AsyncClient(timeout=15) as http:
        tok = await http.post("https://appleid.apple.com/auth/token", data={
            "client_id": client_id, "client_secret": secret, "code": code, "grant_type": "authorization_code"})
        if tok.status_code != 200:
            logger.warning("Apple token exchange failed: %s", tok.text[:200])
            return False
        data = tok.json()
        token, hint = (data["refresh_token"], "refresh_token") if data.get("refresh_token") else (data.get("access_token"), "access_token")
        r = await http.post("https://appleid.apple.com/auth/revoke", data={
            "client_id": client_id, "client_secret": secret, "token": token, "token_type_hint": hint})
        return r.status_code == 200


@api_router.post("/auth/delete-account")
async def delete_account(body: DeleteAccountBody, request: Request):
    user = await get_current_user(request)
    uid = user.user_id
    apple_revoked = False
    if user.apple_linked and body.apple_authorization_code:
        try:
            apple_revoked = await revoke_apple(body.apple_authorization_code)
        except Exception:  # noqa: BLE001
            logger.exception("Apple revoke failed for %s", uid)
    async for doc in db.scripts.find({"user_id": uid}, {"_id": 0}):
        for k, v in doc.items():
            if k.startswith("audio_") and k.endswith("_id") and v:
                try:
                    await audio_fs.delete(ObjectId(v))
                except Exception:  # noqa: BLE001
                    pass
    await db.scripts.delete_many({"user_id": uid})
    await db.med_sessions.delete_many({"user_id": uid})
    await db.checkins.delete_many({"user_id": uid})
    await db.reports.delete_many({"user_id": uid})
    await db.user_sessions.delete_many({"user_id": uid})
    for r in await db.promo_redemptions.find({"user_id": uid}, {"_id": 0, "code": 1}).to_list(100):
        await db.promo_codes.update_one({"code": r["code"], "uses": {"$gt": 0}}, {"$inc": {"uses": -1}})
    await db.promo_redemptions.delete_many({"user_id": uid})
    await db.users.delete_one({"user_id": uid})
    logger.info("Deleted account %s (apple_revoked=%s)", uid, apple_revoked)
    return {"ok": True, "apple_revoked": apple_revoked}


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


# ---------- Weekly reflection ----------
MOOD_NOTES = {
    "anxious": "Anxious showed up most this week. Notice it without judging it. Your breath is always there to come back to.",
    "overwhelmed": "It's been a full week. Small pauses count more than long ones. Be gentle with yourself.",
    "tired": "Tired came up often. Rest is not a reward to earn. It's part of being whole.",
    "sad": "Sadness visited this week. Let it be here, and let yourself be cared for too.",
    "restless": "Restless energy came up often. Slow, longer out-breaths can help it settle.",
    "unfocused": "Your mind wandered a lot this week. That's normal. Each time you return is the practice.",
    "calm": "Calm showed up most this week. Notice what helped, so you can find your way back to it.",
    "grateful": "Gratitude came up often this week. Let it widen, and share it with someone today.",
}


@api_router.get("/reflection/week")
async def weekly_reflection(request: Request, tz_offset_min: int = 0):
    """Last 7 local days: minutes per day, moods (check-ins + meditation moods) and a gentle note. No AI cost."""
    user = await get_current_user(request)
    offset = timedelta(minutes=tz_offset_min)
    today = (now_utc() + offset).date()
    start = today - timedelta(days=6)
    since = (datetime.combine(start, datetime.min.time(), tzinfo=timezone.utc) - offset - timedelta(days=1)).isoformat()
    local = lambda iso: (datetime.fromisoformat(iso) + offset).date()  # noqa: E731
    minutes = {start + timedelta(days=i): 0.0 for i in range(7)}
    sessions = 0
    for d in await db.med_sessions.find({"user_id": user.user_id, "completed_at": {"$gte": since}}, {"_id": 0, "duration_sec": 1, "completed_at": 1}).to_list(1000):
        day = local(d["completed_at"])
        if day in minutes:
            minutes[day] += d["duration_sec"] / 60
            sessions += 1
    moods: dict = {}
    for coll, field in ((db.checkins, "mood"), (db.scripts, "mood")):
        q = {"user_id": user.user_id, "created_at": {"$gte": since}}
        if coll.name == "scripts":
            q["audience"] = {"$ne": "kids"}
        for d in await coll.find(q, {"_id": 0, field: 1, "created_at": 1}).to_list(1000):
            if local(d["created_at"]) in minutes and d.get(field):
                m = d[field].lower()
                moods[m] = moods.get(m, 0) + 1
    active = sum(1 for v in minutes.values() if v > 0)
    total = round(sum(minutes.values()))
    top = max(moods, key=moods.get) if moods else None
    best = max(minutes, key=minutes.get) if active else None
    if not active and not moods:
        note = "A new week is a fresh start. Even one quiet minute counts."
    elif top in MOOD_NOTES:
        note = MOOD_NOTES[top]
    else:
        note = f"You showed up {active} {'day' if active == 1 else 'days'} this week. That's how calm becomes a habit."
    return {
        "days": [{"date": d.isoformat(), "minutes": round(v)} for d, v in minutes.items()],
        "total_minutes": total, "sessions": sessions, "active_days": active,
        "moods": sorted(({"mood": k, "count": v} for k, v in moods.items()), key=lambda x: -x["count"])[:5],
        "top_mood": top, "best_day": best.isoformat() if best else None, "note": note,
    }


LIGHTER_MOODS = {"calm", "grateful", "happy", "content", "peaceful"}


@api_router.get("/checkins/trend")
async def checkin_trend(request: Request, tz_offset_min: int = 0, weeks: int = 6):
    """Check-ins per rolling 7-day week (oldest first), split into lighter and heavier moods, plus a gentle note."""
    user = await get_current_user(request)
    weeks = max(2, min(weeks, 12))
    offset = timedelta(minutes=tz_offset_min)
    today = (now_utc() + offset).date()
    first = today - timedelta(days=7 * weeks - 1)
    since = (datetime.combine(first, datetime.min.time(), tzinfo=timezone.utc) - offset - timedelta(days=1)).isoformat()
    rows = [{"week_start": (first + timedelta(days=7 * i)).isoformat(), "lighter": 0, "heavier": 0} for i in range(weeks)]
    for d in await db.checkins.find({"user_id": user.user_id, "created_at": {"$gte": since}}, {"_id": 0, "mood": 1, "created_at": 1}).to_list(2000):
        i = ((datetime.fromisoformat(d["created_at"]) + offset).date() - first).days // 7
        if 0 <= i < weeks:
            rows[i]["lighter" if d["mood"].lower() in LIGHTER_MOODS else "heavier"] += 1
    for r in rows:
        r["total"] = r["lighter"] + r["heavier"]
    now, before = rows[-1], [r for r in rows[:-1] if r["total"]]
    total = sum(r["total"] for r in rows)
    if not total:
        note = "Check in once a day and you'll see your weeks take shape here."
    elif not now["total"]:
        note = "No check-ins yet this week. Whenever you're ready, just notice how you feel."
    elif not before:
        note = "Your first week of noticing. Every check-in helps you understand yourself a little more."
    else:
        share_now = now["lighter"] / now["total"]
        share_before = sum(r["lighter"] for r in before) / sum(r["total"] for r in before)
        if share_now > share_before + 0.1:
            note = "Lighter days are showing up more this week. Notice what's helping."
        elif share_now < share_before - 0.1:
            note = "This week has felt heavier. That's okay. Be gentle with yourself and keep noticing."
        else:
            note = "Your weeks have felt steady. Showing up to notice is the practice."
    return {"weeks": rows, "total": total, "note": note}


# ---------- AI meditation scripts ----------
SYSTEM_PROMPT = (
    "You are a warm, grounded meditation guide. Write a guided meditation script the listener reads slowly "
    "while a timer runs. Output format: first line is a short evocative title (max 6 words, no quotes, no prefix). "
    "Then a blank line. Then the script in short calm paragraphs (2-3 sentences each). Use plain text only, "
    "no markdown, no headings, no bullet points, no emojis. Write in short, simple, spoken phrases (not literary "
    "prose), separated by '...' wherever the listener should pause and breathe. Include gentle breath cues. "
    "Length: roughly 90 words per minute of requested duration, capped at 700 words. Write in American English "
    "spelling and vocabulary only (for example color, favorite, cozy, mom)."
)

KIDS_PROMPT = (
    "You are a gifted children's author writing a calm bedtime story for children aged 4 to 10. Each story must feel "
    "like it came from a different book: follow the story blueprint you are given exactly (its shape, point of view, "
    "tone and opening), so the listener cannot guess what happens next. Real stories have a small surprise, a "
    "character who wants something, and an ending that follows from that particular story, not a general lesson. "
    "Avoid stock bedtime formulas: do not open with 'Once upon a time' or 'Close your eyes', do not make every story a "
    "walk with a guide who tells you to breathe, do not end with the character simply falling asleep under the stars "
    "unless the blueprint asks for it, and do not repeat phrases like 'soft and slow', 'cozy and warm' or 'as light as "
    "a feather'. Fold one or two calming breaths into the action itself (blowing on a dandelion, a sail filling with "
    "air, cooling cocoa) rather than as instructions. Simple words, short sentences, gentle and safe: nothing scary, "
    "sad or loud, and wind down in the last paragraphs so the child is ready to sleep. Output format: first line is "
    "a short story title (max 6 words, no quotes, no prefix). Then a blank line. Then paragraphs of 3 to 5 sentences "
    "each (never one-line paragraphs). Plain text only, no markdown, no headings, no emojis. Use '...' only for a few "
    "real pauses. Length: roughly 80 words per minute of requested duration, capped at 600 words. Write in American "
    "English spelling and vocabulary only (for example color, favorite, cozy, mom, pajamas, flashlight)."
)


@api_router.get("/usage")
async def get_usage(request: Request):
    user = await get_current_user(request)
    return await usage_for(user.user_id)


# ---------- About me (personalization) + check-ins ----------
class KidInfo(BaseModel):
    name: str = Field(min_length=1, max_length=30)
    age: int = Field(ge=0, le=18)


class AboutMe(BaseModel):
    reasons: List[Literal["stress", "sleep", "parenting", "focus", "connection", "grief"]] = Field(default_factory=list, max_length=6)
    role: Optional[str] = Field(default=None, max_length=200)  # one or more roles, comma-separated
    weighs: Optional[str] = Field(default=None, max_length=300)
    whole: Optional[str] = Field(default=None, max_length=300)
    style: Optional[Literal["gentle", "direct", "spiritual", "practical"]] = None
    kids: List[KidInfo] = Field(default_factory=list, max_length=6)


class CheckinBody(BaseModel):
    mood: str = Field(min_length=1, max_length=30)


@api_router.get("/me/about")
async def get_about(request: Request):
    user = await get_current_user(request)
    doc = await db.users.find_one({"user_id": user.user_id}, {"_id": 0, "about": 1})
    return (doc or {}).get("about") or {}


@api_router.put("/me/about")
async def put_about(body: AboutMe, request: Request):
    user = await get_current_user(request)
    await db.users.update_one({"user_id": user.user_id}, {"$set": {"about": body.model_dump()}})
    return body.model_dump()


@api_router.post("/checkins")
async def add_checkin(body: CheckinBody, request: Request):
    user = await get_current_user(request)
    doc = {"id": uuid.uuid4().hex, "user_id": user.user_id, "mood": body.mood.strip().lower(), "created_at": now_utc().isoformat()}
    await db.checkins.insert_one(dict(doc))
    return doc


@api_router.get("/checkins")
async def list_checkins(request: Request, limit: int = 7):
    user = await get_current_user(request)
    return await db.checkins.find({"user_id": user.user_id}, {"_id": 0}).sort("created_at", -1).to_list(max(1, min(limit, 30)))


async def personal_context(uid: str) -> str:
    """Short context from 'About me' and recent check-ins so meditations feel written for this person."""
    doc = await db.users.find_one({"user_id": uid}, {"_id": 0, "about": 1}) or {}
    a = doc.get("about") or {}
    bits = []
    if a.get("reasons"):
        bits.append("They came to Stillwater for: " + ", ".join(a["reasons"]) + ".")
    if a.get("role"):
        bits.append(f"Their roles in life: {a['role']}.")
    if a.get("weighs"):
        bits.append(f"What weighs on them lately: {a['weighs']}.")
    if a.get("whole"):
        bits.append(f"What helps them feel whole: {a['whole']}.")
    if a.get("style"):
        bits.append(f"Preferred guidance style: {a['style']}.")
    if a.get("kids"):
        bits.append("Their children: " + ", ".join(f"{k['name']} ({k['age']})" for k in a["kids"]) + ".")
    recent = await db.checkins.find({"user_id": uid}, {"_id": 0, "mood": 1}).sort("created_at", -1).to_list(5)
    if recent:
        bits.append("Their recent check-in moods, newest first: " + ", ".join(c["mood"] for c in recent) + ".")
    if not bits:
        return ""
    return ("\n\nAbout the listener (use gently and naturally, never list it back; help them feel connected, "
            "whole and aware of the present moment): " + " ".join(bits))


STORY_GUIDES = ["a sleepy otter", "a kind old owl", "a tiny firefly", "a gentle whale", "a fluffy cloud lamb", "a slow turtle",
                "a little fox cub", "a snow hare", "a humming bee", "a baby elephant", "a moon moth", "a dreamy koala",
                "a shy hedgehog", "a lantern-carrying mouse", "a soft-winged dragonfly", "a big friendly bear", "a seahorse",
                "a paper-boat captain", "a star-collecting squirrel", "a dozy panda", "a cloud whale", "a garden snail"]
STORY_PLACES = ["a moonlit meadow", "a quiet harbor", "a treehouse in the rain", "a snowy pine forest", "a lavender field",
                "a coral reef at dusk", "a hot-air balloon above the clouds", "a sleepy desert oasis", "a lighthouse",
                "a mossy riverbank", "a cottage garden at night", "a mountain lake", "a library of dreams", "a bamboo grove",
                "a bakery at bedtime", "a sailboat on a calm sea", "a starlit rooftop", "a firefly-lit pond", "an apple orchard in the fall"]
# How the story is built. Each family rotates through these so stories never follow the same rhythm.
STORY_SHAPES = [
    "a small mystery: a strange, gentle clue (a sound, a footprint, a glow) is followed until its cozy explanation is found",
    "a lost-and-found: something precious goes missing and is found somewhere unexpected and funny",
    "a gift: the main character secretly makes a present for a friend, and something goes a little wrong first",
    "swapped places: two very different characters swap jobs or homes for one evening and learn what the other loves",
    "a collection: the character gathers several special things one by one, each from a different little place",
    "a problem to fix: a tiny problem in the neighborhood (a squeaky gate, a stuck kite) is solved in a clever way",
    "a letter or message arrives and leads somewhere: the story follows who sent it and why",
    "told by an object: the narrator is an everyday thing (a teacup, a lantern, a boot) watching one evening",
    "a backwards story: begin at the peaceful ending, then go back and tell how everyone got there",
    "a celebration being prepared: the whole place quietly gets ready for a nighttime festival, with one surprise",
    "a misunderstanding: one character thinks something is happening, but the truth is different and sweet",
    "a small fear made friendly: the character is unsure about something new and slowly discovers it is kind",
    "a journey home: the character is far from home at dusk and finds the way back with help from unlikely friends",
    "a wish: a modest wish is made and comes true in a surprising, unexpected form",
    "a counting tale: something happens once, twice, three times… each time a little different, until the last",
    "a teaching moment reversed: a young character teaches an older one how to do something",
]
STORY_POVS = ["told in the third person about the main character", "told in the first person by the main character",
              "told to the child as 'you', who becomes part of the story", "told by a wise older narrator who saw it happen"]
STORY_TONES = ["quietly funny, with one gentle joke", "poetic and wondering", "warm and homey", "curious and clever",
               "dreamy and a little magical", "like a folk tale from far away"]
STORY_OPENINGS = ["open with a line of dialogue", "open with an unusual sound", "open with a question the character asks",
                  "open in the middle of something already happening", "open by describing the weather in a surprising way",
                  "open with a small, curious fact about the main character", "open with a list of three odd things"]
# Story styles parents can pick. Each narrows the story shapes (by their opening words) and sets the tone.
STORY_STYLES = {
    "mystery": {"tone": "curious and clever, with a gentle puzzle the listener can try to solve",
                "shapes": ("a small mystery", "a lost-and-found", "a letter", "a misunderstanding")},
    "funny": {"tone": "quietly funny and silly, with a few gentle jokes and funny sounds, but calm by the end",
              "shapes": ("swapped places", "a misunderstanding", "a problem to fix", "a counting tale", "a teaching moment")},
    "magical": {"tone": "dreamy and magical, full of soft wonder",
                "shapes": ("a wish", "a celebration", "told by an object", "a backwards story", "a small fear")},
    "adventure": {"tone": "brave and curious, gently exciting in the middle and calm at the end",
                  "shapes": ("a journey home", "a collection", "a letter", "a problem to fix", "a lost-and-found")},
    "cozy": {"tone": "warm, homey and snug",
             "shapes": ("a gift", "a celebration", "a teaching moment", "a small fear", "told by an object")},
}


async def fresh_story_brief(uid: str, style: Optional[str] = None) -> tuple:
    """Make every story new for this family: avoid their past titles and pick a guide + place they haven't had lately.
    A chosen story style narrows the shapes and sets the tone; "surprise" (or none) keeps everything open."""
    past = await db.scripts.find({"user_id": uid, "audience": "kids"}, {"_id": 0, "title": 1, "brief": 1, "content": 1}) \
        .sort("created_at", -1).to_list(40)
    recent = [p["brief"].split("|") for p in past if p.get("brief") and "|" in p["brief"]]
    chosen = STORY_STYLES.get(style or "")
    shapes = [s for s in STORY_SHAPES if s.startswith(chosen["shapes"])] if chosen else STORY_SHAPES

    def pick(options: list, idx: int, keep: int):
        used = {r[idx] for r in recent[:keep] if len(r) > idx}
        return random.choice([o for o in options if o not in used] or options)

    # Guide, place, story shape, point of view and opening each rotate on their own.
    guide = pick(STORY_GUIDES, 0, len(STORY_GUIDES) - 1)
    place = pick(STORY_PLACES, 1, len(STORY_PLACES) - 1)
    shape = pick(shapes, 2, max(len(shapes) - 1, 0))
    pov = pick(STORY_POVS, 3, 2)
    opening = pick(STORY_OPENINGS, 4, 4)
    tone = chosen["tone"] if chosen else random.choice(STORY_TONES)
    titles = [p["title"] for p in past if p.get("title")][:30]
    out = (f" Story blueprint. Main character: {guide}. Setting: {place}. Shape: {shape}. Point of view: {pov}. "
           f"Tone: {tone}. Opening: {opening} (this is for the first sentence of the story itself, after the title line; "
           f"always write the short title on its own first line). Give the main character a fresh name and a quirk of their own.")
    if titles:
        out += (" It must be completely different from these earlier stories (no repeated titles, characters, places or "
                "plots): " + "; ".join(titles) + ".")
    starts = [re.split(r"(?<=[.!?])\s", p["content"].strip(), 1)[0][:140] for p in past[:8] if p.get("content")]
    if starts:
        out += " Do not begin or flow like these recent stories, which started: " + " | ".join(starts) + "."
    return out, f"{guide}|{place}|{shape}|{pov}|{opening}"


@api_router.post("/meditations/generate")
async def generate_script(body: GenerateRequest, request: Request):
    user = await get_current_user(request)
    usage = await usage_for(user.user_id)
    # The server decides who is Premium (RevenueCat); the app's flag is only used if RevenueCat can't be reached.
    premium = await has_premium(user.user_id)
    free_try = body.free_try if premium is None else not premium
    if usage["month_used"] >= MONTHLY_CAP:
        raise HTTPException(status_code=429, detail=f"You've created {MONTHLY_CAP} new meditations this month. "
                            f"Your saved ones are always here, and new ones refresh on {(month_start() + timedelta(days=32)).replace(day=1).strftime('%B %-d')}.")
    if free_try and usage["free_tries_used"] >= FREE_TRIES:
        if premium is False and not body.free_try:
            # The app thinks this person subscribed, but RevenueCat hasn't linked the purchase to the account yet.
            raise HTTPException(status_code=402, detail="We couldn't confirm your subscription yet. Open Premium and tap "
                                "Restore purchases, then try again.")
        raise HTTPException(status_code=402, detail="You've used your free meditations. Start Premium to keep creating.")
    script_id = uuid.uuid4().hex
    kids = body.audience == "kids"
    brief = None
    series_id: Optional[str] = None
    chapter: Optional[int] = None
    if kids:
        prompt = f"Story theme / how the child feels: {body.mood}. Duration: {body.duration_min} minutes."
        if body.note:
            prompt += f" The child's name or favorite thing (weave it in gently): {body.note}"
        parent = await db.scripts.find_one({"id": body.continue_from, "user_id": user.user_id, "audience": "kids"},
                                           {"_id": 0}) if body.continue_from else None
        if parent:
            series_id = parent.get("series_id") or parent["id"]
            # Always continue from the newest chapter, so tapping "Next chapter" on chapter 1 again never makes a 2nd "Chapter 2".
            latest = await db.scripts.find({"user_id": user.user_id, "series_id": series_id}, {"_id": 0}) \
                .sort("chapter", -1).to_list(1)
            if latest and (latest[0].get("chapter") or 0) > (parent.get("chapter") or 1):
                parent = latest[0]
            chapter = (parent.get("chapter") or 1) + 1
            earlier = await db.scripts.find({"user_id": user.user_id, "$or": [{"series_id": series_id}, {"id": series_id}]},
                                            {"_id": 0, "title": 1}).to_list(50)
            brief = parent.get("brief") if "|" in (parent.get("brief") or "") else None
            prompt += (f" This is CHAPTER {chapter} of an ongoing bedtime series. Keep the same main character with the same "
                       f"name, personality and friends, and the same cozy world, but tell a brand-new gentle adventure that "
                       f"happens tonight (never retell earlier chapters). Right after the title, open the story with a "
                       f"short recap of one or two gentle sentences that starts with 'Last time,' and reminds the child "
                       f"what happened in the last chapter, then begin tonight's new adventure. Start the title with 'Chapter {chapter}: '. Last chapter was titled "
                       f"'{parent['title']}' and began: {parent['content'][:700]} Earlier chapter titles: "
                       + "; ".join(e["title"] for e in earlier) + ".")
        else:
            extra, brief = await fresh_story_brief(user.user_id, body.story_style)
            prompt += extra
    else:
        prompt = f"Mood right now: {body.mood}. Duration: {body.duration_min} minutes."
        if body.note:
            prompt += f" What's on my mind: {body.note}"
        prompt += await personal_context(user.user_id)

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
            if chapter and not title.lower().startswith(f"chapter {chapter}:"):
                bare = re.sub(r"^chapter[^:]*:\s*", "", title, flags=re.I)
                title = f"Chapter {chapter}: {bare}"[:80]
            content = lines[1].strip() if len(lines) > 1 else full
            doc = Script(id=script_id, user_id=user.user_id, mood=body.mood, duration_min=body.duration_min,
                         title=title, content=content, audience=body.audience, free_try=free_try,
                         created_at=now_utc().isoformat(), series_id=series_id, chapter=chapter)
            await db.scripts.insert_one({**doc.model_dump(), **({"brief": brief} if brief else {})})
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


@api_router.post("/meditations/{script_id}/report")
async def report_script(script_id: str, request: Request):
    """Lets people flag AI-generated content; stored for review by the app owner."""
    user = await get_current_user(request)
    s = await db.scripts.find_one({"id": script_id, "user_id": user.user_id}, {"_id": 0, "title": 1, "content": 1})
    if not s:
        raise HTTPException(status_code=404, detail="Not found")
    await db.reports.update_one({"script_id": script_id, "user_id": user.user_id},
                                {"$setOnInsert": {"title": s["title"], "content": s["content"], "created_at": now_utc().isoformat()}},
                                upsert=True)
    await db.scripts.update_one({"id": script_id, "user_id": user.user_id}, {"$set": {"reported": True}})
    return {"ok": True}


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


# ---------- Voice narration (ElevenLabs) ----------
TTS_MODEL = "gpt-4o-mini-tts"
TTS_VOICE = "natasha"
TTS_VERSION = 4  # bump to re-record cached narrations with new voice settings
TTS_SR = 24000  # OpenAI "pcm" output: 24 kHz, 16-bit, mono
# Delivery notes for a real person, not a "meditation voice": natural, unperformed, with breath.
TTS_INSTRUCTIONS = (
    "You are a real woman, an experienced meditation teacher, recording in a quiet room for one listener you care about. "
    "Keep exactly the same voice, tone and pace from the first word to the last. "
    "Speak naturally, the way you actually talk to a friend who is lying down with their eyes closed: relaxed, warm and "
    "sincere, at a slow, unhurried pace. Let your voice have natural human variation: soft breaths before phrases, a "
    "gentle smile in some words, slight lengthening of calming words like 'slowly', 'soften' and 'rest'. At every '...' "
    "take a real, relaxed pause. Never whisper theatrically, never sound like an announcer, an audiobook narrator or a "
    "voice assistant; no sing-song rhythm, no rising endings, no emphasis for effect. Just present, kind and human."
)
TTS_KIDS_INSTRUCTIONS = (
    "You are a real mom sitting on the edge of your child's bed at night, reading a bedtime story softly. Read with a "
    "gentle, rhythmic storyteller's cadence, like a lullaby: an even, rocking flow, slightly slower at the end of each "
    "sentence, a little wonder in your voice, small natural breaths, and real pauses at every '...'. Keep the same calm "
    "voice and pace from the first word to the last. Never sound like a performer, narrator or voice assistant; never "
    "loud, bright or excited."
)
PAUSE_PHRASE, PAUSE_PARAGRAPH, LEAD_IN = 1.2, 3.0, 1.0  # seconds of real silence
tts_locks: dict = {}


def clean_for_tts(text: str) -> str:
    text = re.sub(r"https?://\S+", "", text)
    text = re.sub(r"[*_#>~|`]", "", text)
    return re.sub(r"[ \t]+", " ", text).strip()


def split_phrases(text: str, min_chars: int = 0) -> List[tuple]:
    """Split into takes with real silence after each. Short paragraphs are joined with the next one (up to
    `min_chars`), because very short takes are where the voice speeds up or changes rhythm. Very long
    paragraphs are split at sentence ends."""
    paras = [p.strip() for p in re.split(r"\n\s*\n|\n", text) if re.search(r"\w", p)]
    merged: List[str] = []
    for para in paras:
        if merged and len(merged[-1]) < min_chars and len(merged[-1]) + len(para) <= 1200:
            merged[-1] = f"{merged[-1]}\n\n{para}"
        else:
            merged.append(para)
    out = []
    for para in merged:
        chunks, cur = [], ""
        for sent in re.split(r"(?<=[.!?…])\s+", para):
            if cur and len(cur) + len(sent) > 1200:
                chunks.append(cur)
                cur = sent
            else:
                cur = f"{cur} {sent}".strip()
        if cur:
            chunks.append(cur)
        for i, c in enumerate(chunks):
            out.append((c, PAUSE_PARAGRAPH if i == len(chunks) - 1 else PAUSE_PHRASE))
    return out


def silence(sec: float) -> bytes:
    return b"\x00\x00" * int(sec * TTS_SR)


def encode_mp3(pcm: bytes) -> bytes:
    enc = lameenc.Encoder()
    enc.set_bit_rate(64)
    enc.set_in_sample_rate(TTS_SR)
    enc.set_channels(1)
    enc.set_quality(2)
    return bytes(enc.encode(pcm)) + bytes(enc.flush())


async def synthesize(text: str, instructions: str, voice: str = TTS_VOICE) -> bytes:
    """Record each paragraph in one natural take, then stitch with real silences for a slow, meditative pace."""
    tts = OpenAITextToSpeech(api_key=EMERGENT_LLM_KEY)
    oa_voice = VOICES[voice]["openai"] if voice in VOICES else voice
    sem = asyncio.Semaphore(5)
    phrases = split_phrases(text)

    async def one(phrase: str) -> bytes:
        async with sem:
            # Same model and voice for every paragraph, so the guide never changes mid-story.
            # Retry instead of switching to another model; if it still fails the whole narration fails cleanly.
            last: Exception | None = None
            for attempt in range(3):
                try:
                    return await asyncio.wait_for(
                        tts.generate_speech(text=phrase, model=TTS_MODEL, voice=oa_voice,
                                            instructions=f"{instructions} {VOICES[voice]['persona']}", response_format="pcm"), timeout=120)
                except Exception as e:  # noqa: BLE001
                    last = e
                    logger.warning("TTS attempt %s failed: %s", attempt + 1, e)
                    await asyncio.sleep(1.5 * (attempt + 1))
            raise last  # type: ignore[misc]

    clips = await asyncio.gather(*(one(p) for p, _ in phrases))
    pcm = bytearray(silence(LEAD_IN))
    for clip, (_, pause) in zip(clips, phrases):
        pcm += clip[: len(clip) - len(clip) % 2] + silence(pause)
    return encode_mp3(bytes(pcm))


# Calm guide voices: five real-sounding women (ElevenLabs meditation/sleep voices).
# "openai" is only used if ElevenLabs can't be reached or its monthly quota is used up; then the WHOLE
# narration uses that one voice, so the guide never changes mid-story.
VOICES = {
    "natasha": {"name": "Natasha", "el": "Atp5cNFg1Wj5gyKD7HWV", "openai": "coral",
                "persona": "Your voice is warm, motherly and full of quiet kindness."},
    "charlotte": {"name": "Charlotte", "el": "uhYnkYTBc711oAY590Ea", "openai": "sage",
                  "persona": "Your voice is calm, grounded and steady, like a wise friend."},
    "leona": {"name": "Leona", "el": "9BDgg2Q7WSrW0x8naPLw", "openai": "shimmer",
              "persona": "Your voice is soft, light and close."},
    "mira": {"name": "Mira", "el": "DVxf8tkOIac2UAoDXYVS", "openai": "shimmer",
             "persona": "Your voice is gentle and dreamy, made for bedtime stories."},
    "trinity": {"name": "Trinity", "el": "2qfp6zPuviqeCOZIE9RZ", "openai": "nova",
                "persona": "Your voice is slow, low and soothing, made for sleep."},
    "lumiere": {"name": "Lumiere", "el": "3Tw8C9N2okjMpXowdRPp", "openai": "shimmer",
                "persona": "Your voice is calm, soothing and softly meditative."},
}
VoiceId = Literal["natasha", "charlotte", "leona", "mira", "trinity", "lumiere"]
ELEVEN_KEY = os.environ.get("ELEVENLABS_API_KEY", "")
ELEVEN_MODEL = "eleven_multilingual_v2"
ELEVEN_SEM = asyncio.Semaphore(3)


async def synthesize_eleven(text: str, voice: str, kids: bool) -> bytes:
    """Each take is a paragraph or more; previous/next text is sent so tone and rhythm flow across takes.
    Stories are read in long takes with steady settings, so the pace stays even like a storyteller."""
    phrases = split_phrases(text, min_chars=550 if kids else 160)
    texts = [p for p, _ in phrases]
    # Higher stability and no style exaggeration keep the speed and rhythm the same from start to finish.
    settings = {"stability": 0.8 if kids else 0.68, "similarity_boost": 0.8, "style": 0.0,
                "use_speaker_boost": True, "speed": 0.9 if kids else 0.88}
    sem = ELEVEN_SEM  # shared by every narration, so the plan's concurrent-request limit isn't exceeded
    async with httpx.AsyncClient(timeout=120) as client:
        async def one(i: int) -> bytes:
            body = {"text": texts[i], "model_id": ELEVEN_MODEL, "voice_settings": settings,
                    "previous_text": " ".join(texts[max(0, i - 2):i]) or None,
                    "next_text": " ".join(texts[i + 1:i + 2]) or None}
            async with sem:
                for attempt in range(3):
                    r = await client.post(f"https://api.elevenlabs.io/v1/text-to-speech/{VOICES[voice]['el']}",
                                          params={"output_format": f"pcm_{TTS_SR}"},
                                          headers={"xi-api-key": ELEVEN_KEY}, json=body)
                    if r.status_code == 200:
                        return r.content
                    if r.status_code in (401, 402, 403) or "quota" in r.text:
                        break  # no point retrying: key/quota problem
                    await asyncio.sleep(1.5 * (attempt + 1))
                raise RuntimeError(f"ElevenLabs {r.status_code}: {r.text[:200]}")
        clips = await asyncio.gather(*(one(i) for i in range(len(texts))))
    pcm = bytearray(silence(LEAD_IN))
    for clip, (_, pause) in zip(clips, phrases):
        pcm += clip[: len(clip) - len(clip) % 2] + silence(pause)
    return encode_mp3(bytes(pcm))


# ---------- Voice usage guard: keep a reserve of the monthly ElevenLabs characters ----------
ELEVEN_RESERVE_PCT = float(os.environ.get("ELEVEN_RESERVE_PCT", "5"))  # stop new narrations for users below this % left
_eleven_usage: dict = {"at": 0.0, "data": None}


async def eleven_usage(force: bool = False) -> Optional[dict]:
    if not force and _eleven_usage["data"] and time.monotonic() - _eleven_usage["at"] < 60:
        return _eleven_usage["data"]
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            r = await client.get("https://api.elevenlabs.io/v1/user/subscription", headers={"xi-api-key": ELEVEN_KEY})
        if r.status_code != 200:
            return _eleven_usage["data"]
        j = r.json()
        data = {"used": j.get("character_count", 0), "limit": j.get("character_limit", 0), "tier": j.get("tier"),
                "resets_at": j.get("next_character_count_reset_unix")}
        _eleven_usage.update(at=time.monotonic(), data=data)
        return data
    except Exception:  # noqa: BLE001
        return _eleven_usage["data"]


async def voice_budget_ok(user: "User", chars: int) -> bool:
    """Owner always allowed; others stop once this narration would dip into the reserve."""
    if user.is_admin:
        return True
    u = await eleven_usage()
    if not u or not u["limit"]:
        return True
    reserve = u["limit"] * ELEVEN_RESERVE_PCT / 100
    return u["limit"] - u["used"] - chars >= reserve


@api_router.get("/admin/voice-usage")
async def admin_voice_usage(request: Request):
    await require_admin(request)
    u = await eleven_usage(force=True)
    if not u:
        raise HTTPException(502, "Couldn't reach ElevenLabs")
    since = datetime.fromtimestamp(u["resets_at"], timezone.utc) - timedelta(days=30) if u.get("resets_at") else month_start()
    narrations = await db.audio_log.count_documents({"at": {"$gte": since.isoformat()}})
    return {**u, "reserve_pct": ELEVEN_RESERVE_PCT, "narrations_this_cycle": narrations}


async def narrate(text: str, voice: str, kids: bool = False) -> bytes:
    """Only real ElevenLabs voices. If ElevenLabs fails nothing is saved, so the next play simply tries again."""
    started = time.monotonic()
    audio = await synthesize_eleven(text, voice, kids)
    logger.info("narration elevenlabs voice=%s kids=%s chars=%d secs=%.1f", voice, kids, len(text), time.monotonic() - started)
    _eleven_usage["at"] = 0.0  # refresh usage on next check
    await db.audio_log.insert_one({"at": now_utc().isoformat(), "voice": voice, "chars": len(text), "kids": kids})
    return audio
SAMPLE_TEXT = "Hi... I'm really glad you're here. Let's take one slow breath in together... and gently let it go."


def audio_fields(voice: str) -> tuple:
    return f"audio_{voice}_id", f"audio_{voice}_version"


@api_router.post("/meditations/{script_id}/audio")
async def script_audio(script_id: str, request: Request, voice: VoiceId = "natasha"):
    user = await get_current_user(request)
    doc = await db.scripts.find_one({"id": script_id, "user_id": user.user_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    id_field, ver_field = audio_fields(voice)
    key = f"{script_id}:{voice}"
    lock = tts_locks.setdefault(key, asyncio.Lock())
    async with lock:
        doc = await db.scripts.find_one(
            {"id": script_id}, {"_id": 0, id_field: 1, ver_field: 1, "title": 1, "content": 1, "audience": 1})
        if not doc.get(id_field) or doc.get(ver_field) != TTS_VERSION:
            kids_audio = doc.get("audience") == "kids"
            tts_text = clean_for_tts(f"{doc['title']}.\n\n{doc['content']}")
            if not await voice_budget_ok(user, len(tts_text)):
                raise HTTPException(status_code=503, detail="Our voices are resting for the rest of the month. You can still read along, and voiced replays of saved meditations keep working.")
            try:
                audio = await narrate(tts_text, voice, kids_audio)
            except Exception:  # noqa: BLE001
                logger.exception("TTS failed for %s", key)
                raise HTTPException(status_code=502, detail="Voice generation failed")
            file_id = await audio_fs.upload_from_stream(f"{script_id}_{voice}.mp3", audio)
            old = doc.get(id_field)
            await db.scripts.update_one({"id": script_id}, {"$set": {id_field: str(file_id), ver_field: TTS_VERSION}})
            if old:
                try:
                    await audio_fs.delete(ObjectId(old))
                except Exception:  # noqa: BLE001
                    pass
    tts_locks.pop(key, None)
    return {"url": f"/api/audio/{script_id}.mp3?voice={voice}"}


@api_router.get("/audio/{script_id}.mp3")
async def get_audio(script_id: str, voice: VoiceId = "natasha"):
    id_field, _ = audio_fields(voice)
    doc = await db.scripts.find_one({"id": script_id}, {"_id": 0, id_field: 1})
    if not doc or not doc.get(id_field):
        raise HTTPException(status_code=404, detail="Audio not found")
    stream = await audio_fs.open_download_stream(ObjectId(doc[id_field]))
    data = await stream.read()
    return Response(content=data, media_type="audio/mpeg", headers={"Cache-Control": "public, max-age=31536000"})


@api_router.get("/voices/{voice}/sample.mp3")
async def voice_sample(voice: VoiceId):
    lock = tts_locks.setdefault(f"sample:{voice}", asyncio.Lock())
    async with lock:
        doc = await db.voice_samples.find_one({"voice": voice, "version": TTS_VERSION}, {"_id": 0})
        if not doc:
            try:
                audio = await narrate(SAMPLE_TEXT, voice)
            except Exception:  # noqa: BLE001
                logger.exception("sample TTS failed for %s", voice)
                raise HTTPException(status_code=502, detail="Voice sample failed")
            file_id = await audio_fs.upload_from_stream(f"sample_{voice}.mp3", audio)
            doc = {"voice": voice, "version": TTS_VERSION, "file_id": str(file_id)}
            await db.voice_samples.update_one({"voice": voice}, {"$set": doc}, upsert=True)
    stream = await audio_fs.open_download_stream(ObjectId(doc["file_id"]))
    data = await stream.read()
    return Response(content=data, media_type="audio/mpeg", headers={"Cache-Control": "public, max-age=86400"})


@api_router.get("/")
async def root():
    return {"message": "Stillwater API"}


ARTWORK_PATH = Path(__file__).parent / "static" / "artwork.png"


STORE_KIT = Path(__file__).parent.parent / "store_assets" / "Stillwater_1.0.3_store_kit.zip"


@api_router.get("/download/store-kit.zip")
async def download_store_kit():
    """App Store screenshots, previews and release notes for the owner to download."""
    if not STORE_KIT.exists():
        raise HTTPException(404, "Not available")
    return FileResponse(STORE_KIT, media_type="application/zip", filename=STORE_KIT.name)


WEBSITE_KIT = Path("/app/store_assets/website.zip")


@api_router.get("/download/website-images.zip")
async def download_website_images():
    """Images for stillwatercalmandsleep.com for the owner to download."""
    if not WEBSITE_KIT.exists():
        raise HTTPException(404, "Not available")
    return FileResponse(WEBSITE_KIT, media_type="application/zip", filename="stillwater-website-images.zip")


@api_router.get("/artwork.png")
async def artwork():
    """Stillwater artwork for the iPhone lock screen / Control Center player."""
    return FileResponse(ARTWORK_PATH, media_type="image/png", headers={"Cache-Control": "public, max-age=604800"})


SUPPORT_EMAIL = "design@mozeid.com"

LEGAL_PAGES = {
    "support": ("Support", f"""
<p>We're here to help with anything in Stillwater: sign-in, subscriptions, voices, kids stories or your data.</p>
<h2>Contact us</h2>
<p>Email <a href="mailto:{SUPPORT_EMAIL}">{SUPPORT_EMAIL}</a>. We usually reply within 2 business days.</p>
<h2>Common questions</h2>
<p><b>How do I cancel or manage my subscription?</b> Open the Settings app on your iPhone → your name → Subscriptions → Stillwater.</p>
<p><b>I already paid. How do I get Premium back?</b> Open Stillwater → Profile → Stillwater Premium → Restore purchases.</p>
<p><b>How do I change the guide voice?</b> Tap the "Voice" chip on the create or session screen, or go to Profile → Guide voice.</p>
<p><b>How do I turn off AI features?</b> Profile → Privacy → turn off "AI meditations &amp; voice".</p>
<p><b>How do I delete my account?</b> Profile → Delete account. This permanently erases your data.</p>
<p>Read our <a href="https://stillwatercalmandsleep.com/privacy">Privacy Policy</a> and <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/">Terms of Use</a>.</p>
"""),
    "privacy": ("Privacy Policy", f"""
<p>Stillwater ("we") helps you meditate, breathe and wind down. This policy explains what we collect and why.</p>
<h2>What we collect</h2>
<ul>
<li><b>Account details</b>: your name and email address, or the details Apple shares when you use Sign in with Apple.</li>
<li><b>Practice data</b>: the moods you choose, meditations and stories you create, your sessions, streaks, favorites, check-ins and settings such as voice and sound volume.</li>
<li><b>About me (optional)</b>: answers you choose to give, such as what brings you here, your role, what weighs on you, your preferred style and your children's first names and ages. You can edit or clear them anytime in Profile → About me.</li>
<li><b>Purchases</b>: if you subscribe, Apple handles payment. We only receive your subscription status, through our subscription provider RevenueCat.</li>
<li><b>Content reports</b>: if you tap the flag icon to report a meditation or story, we store the report together with the title and text of the reported item and the time it was reported, so we can review it.</li>
<li><b>Server logs</b>: like most online services, our servers automatically record technical information when the app connects, such as your IP address, the time of the request and the page or feature requested. We use these logs only to keep the service running, secure and free of abuse, and keep them for a limited time.</li>
</ul>
<h2>How we use it</h2>
<p>We use your data only to run the app: to sign you in, create personalized meditations and bedtime stories, play narration, and show your history. Only after you tap Allow on the in-app AI permission screen, your chosen mood, length and optional note, together with your About me answers and recent check-in moods, are sent to Anthropic (Claude) to write the script, and the script text is sent to ElevenLabs to create the narration audio. Your name, email and account details are not sent. You can withdraw this permission anytime in Profile → Privacy. We do not sell your data and we do not use it for advertising or tracking.</p>
<h2>Using Stillwater without an account</h2>
<p>You can try breathing exercises and timers without an account. In that case nothing is stored on our servers.</p>
<h2>Children</h2>
<p>The Kids area is meant to be used by a parent or guardian with their child. Children do not create accounts. A parent may optionally enter a child's first name and age (in About me, or in the note when creating a story). Only after the parent taps Allow on the in-app AI permission screen, this may be included in the text sent to Anthropic (Claude) to write meditations and stories, and in the script text sent to ElevenLabs to voice them. Parents can edit or clear this anytime in Profile → About me, withdraw AI permission in Profile → Privacy, or delete everything with Profile → Delete account.</p>
<h2>Face ID</h2>
<p>Face ID is handled entirely by your device. We never receive or store biometric data.</p>
<h2>Keeping and deleting your data</h2>
<p>We keep your data while your account is active. You can delete your account and all associated data at any time in the app under Profile → Delete account. You can also email us at <a href="mailto:{SUPPORT_EMAIL}">{SUPPORT_EMAIL}</a>.</p>
<h2>Contact</h2>
<p>Questions? Write to <a href="mailto:{SUPPORT_EMAIL}">{SUPPORT_EMAIL}</a>.</p>
"""),
    "terms": ("Terms of Use", f"""
<p>By using Stillwater you agree to these terms and to Apple's <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/">Standard End User License Agreement</a>.</p>
<h2>Wellness, not medical advice</h2>
<p>Stillwater offers relaxation and mindfulness content. It is not medical or psychological treatment. If you are struggling, please contact a qualified professional.</p>
<h2>Subscriptions</h2>
<p>Stillwater Premium is an auto-renewing subscription billed through your Apple ID. A free trial, when offered, converts to a paid subscription unless you cancel at least 24 hours before it ends. Manage or cancel anytime in your App Store account settings.</p>
<p>Fair use: Premium includes up to 30 new AI meditations or stories per calendar month. Saved meditations and favorites can be replayed without limit. Free accounts can try 3 AI meditations.</p>
<h2>AI-generated content</h2>
<p>Meditations and stories are written by AI for personal use. We aim to keep them calm and age-appropriate, but they may occasionally be imperfect. Parents should supervise children's use. If anything feels inappropriate, tap the flag icon on the session screen to report it and we will review it.</p>
<h2>Your account</h2>
<p>Keep your login details safe. You may stop using the app and request account deletion at any time.</p>
<h2>Contact</h2>
<p><a href="mailto:{SUPPORT_EMAIL}">{SUPPORT_EMAIL}</a></p>
"""),
}


@api_router.get("/legal/{page}")
async def legal_page(page: Literal["privacy", "terms", "support"]):
    title, body = LEGAL_PAGES[page]
    html = f"""<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Stillwater · {title}</title>
<style>body{{font-family:-apple-system,system-ui,sans-serif;max-width:680px;margin:0 auto;padding:32px 20px;background:#F9F6F0;color:#2C2C28;line-height:1.6}}
h1{{font-weight:500}}h2{{font-size:18px;margin-top:28px}}a{{color:#5E7A5B}}</style></head>
<body><h1>{title}</h1><p style="color:#8A8A80">Last updated June 2026</p>{body}</body></html>"""
    return HTMLResponse(html)


STORE_ASSETS = Path("/app/store_assets")


@api_router.get("/store-assets/{name:path}")
async def store_asset(name: str):
    """Download App Store screenshots/icon prepared for the listing (preview convenience)."""
    path = (STORE_ASSETS / name).resolve()
    if STORE_ASSETS.resolve() not in path.parents or not path.is_file():
        raise HTTPException(status_code=404, detail="Not found")
    media = {".zip": "application/zip", ".md": "text/plain; charset=utf-8"}.get(path.suffix, "image/png")
    return Response(content=path.read_bytes(), media_type=media,
                    headers={"Content-Disposition": f'attachment; filename="{path.name}"'})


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
    try:  # email is optional (Apple private sign-in), so uniqueness only applies when present
        await db.users.drop_index("email_1")
    except OperationFailure:
        pass
    await db.users.create_index("email", unique=True, name="email_unique_present",
                                partialFilterExpression={"email": {"$type": "string"}})
    await db.users.create_index("apple_sub", unique=True, partialFilterExpression={"apple_sub": {"$type": "string"}})
    await db.users.create_index("user_id", unique=True)
    await db.user_sessions.create_index("session_token", unique=True)
    await db.user_sessions.create_index("user_id")
    await db.user_sessions.create_index("expires_at", expireAfterSeconds=0)
    await db.med_sessions.create_index([("user_id", 1), ("completed_at", -1)])
    await db.scripts.create_index("id", unique=True)
    await db.promo_codes.create_index("code", unique=True)
    await db.promo_redemptions.create_index([("code", 1), ("user_id", 1)], unique=True)
    for p in PROMO_CODES:
        await db.promo_codes.update_one(
            {"code": p["code"]},
            {"$setOnInsert": {"days": p["days"], "max_uses": p["max_uses"], "active": True, "uses": 0}},  # dashboard edits win
            upsert=True,
        )


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
