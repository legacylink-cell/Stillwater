# Iteration 33: ElevenLabs-only narration (no OpenAI fallback), 502 + no cache on failure, log line,
# kids guide/place rotation. Spends at most ONE real ElevenLabs narration (1-min adult, voice=charlotte).
import asyncio
import json
import os
import subprocess
import sys
import time

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
VOICES = ["natasha", "charlotte", "leona", "mira", "trinity"]
STATE = {}


def _mongo():
    env = dict(l.strip().split("=", 1) for l in open("/app/backend/.env") if "=" in l and not l.startswith("#"))
    return MongoClient(env["MONGO_URL"].strip('"'))[env["DB_NAME"].strip('"')]


@pytest.fixture(scope="module")
def user():
    email = f"test_el33_{int(time.time())}@example.com"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"email": email, "password": "TestPass123!", "name": "TEST_EL33"})
    assert r.status_code == 201, r.text
    d = r.json()
    token = d.get("token") or d.get("session_token")
    uid = d["user"]["user_id"]
    h = {"Authorization": f"Bearer {token}"}
    pr = requests.post(f"{BASE_URL}/api/promo/redeem", headers=h, json={"code": "FAMILY2026"})
    assert pr.status_code == 200, pr.text
    open("/tmp/iter33_user.json", "w").write(json.dumps({"token": token, "uid": uid, "email": email}))
    yield {"h": h, "uid": uid, "token": token}
    if os.environ.get("KEEP_TEST_USER") == "1":
        return
    requests.post(f"{BASE_URL}/api/auth/delete-account", headers=h, json={"apple_authorization_code": None})
    db = _mongo()
    n = db.promo_redemptions.delete_many({"user_id": uid, "code": "FAMILY2026"}).deleted_count
    db.promo_codes.update_one({"code": "FAMILY2026"}, {"$inc": {"uses": -n}})


def generate(h, mood, audience, minutes):
    r = requests.post(f"{BASE_URL}/api/meditations/generate", headers=h, stream=True, timeout=180,
                      json={"mood": mood, "duration_min": minutes, "audience": audience})
    assert r.status_code == 200, r.text
    for line in r.iter_lines(decode_unicode=True):
        if line and line.startswith("data: "):
            ev = json.loads(line[6:])
            if ev["type"] == "done":
                return ev["script"]
            if ev["type"] == "error":
                pytest.fail(f"generation error: {ev['message']}")
    pytest.fail("no done event")


# Voice samples are cached (no EL spend)
@pytest.mark.parametrize("v", VOICES)
def test_voice_sample_cached(v):
    r = requests.get(f"{BASE_URL}/api/voices/{v}/sample.mp3", timeout=120)
    assert r.status_code == 200 and r.headers["content-type"].startswith("audio/mpeg")
    assert len(r.content) > 20000


def test_generate_adult_1min(user):
    s = generate(user["h"], "anxious", "adult", 1)
    assert s["audience"] == "adult" and s["title"] and len(s["content"]) > 100
    STATE["adult_id"] = s["id"]
    print("adult chars:", len(s["title"]) + len(s["content"]))


# Failure path: run server code in-process with a bad ElevenLabs key; OpenAI synthesize must never be called.
def test_eleven_failure_502_no_cache_no_openai(user):
    sid = STATE.get("adult_id")
    if not sid:
        pytest.skip("no script")
    helper = os.path.join(os.path.dirname(__file__), "el_fail_helper.txt")
    out = subprocess.run([sys.executable, "-", sid, user["token"], "charlotte"], input=open(helper).read(),
                         capture_output=True, text=True, timeout=180, cwd="/tmp")
    print(out.stdout[-1500:], out.stderr[-1500:])
    assert "STATUS 502" in out.stdout
    assert "GET 404" in out.stdout
    assert "OPENAI_CALLED 0" in out.stdout
    doc = _mongo().scripts.find_one({"id": sid}, {"_id": 0})
    assert not doc.get("audio_charlotte_id")


# The ONE real ElevenLabs narration
def test_real_narration_charlotte(user):
    sid = STATE.get("adult_id")
    if not sid:
        pytest.skip("no script")
    t = time.time()
    r = requests.post(f"{BASE_URL}/api/meditations/{sid}/audio", params={"voice": "charlotte"}, headers=user["h"], timeout=300)
    print(f"narration took {time.time() - t:.1f}s")
    assert r.status_code == 200, r.text
    a = requests.get(f"{BASE_URL}{r.json()['url']}", timeout=60)
    assert a.status_code == 200 and a.headers["content-type"].startswith("audio/mpeg")
    print("mp3 bytes", len(a.content))
    assert len(a.content) > 50000
    doc = _mongo().scripts.find_one({"id": sid}, {"_id": 0})
    assert doc.get("audio_charlotte_id") and doc.get("audio_charlotte_version") == 4
    t = time.time()
    r2 = requests.post(f"{BASE_URL}/api/meditations/{sid}/audio", params={"voice": "charlotte"}, headers=user["h"], timeout=60)
    assert r2.status_code == 200 and time.time() - t < 5
    log = subprocess.run("tail -n 400 /var/log/supervisor/backend.err.log /var/log/supervisor/backend.out.log",
                         shell=True, capture_output=True, text=True).stdout
    lines = [l for l in log.splitlines() if "narration elevenlabs voice=charlotte" in l]
    print("LOG:", lines[-1:] )
    assert lines
    assert "TTS attempt" not in log


# Kids rotation: two stories get different guide AND different place
def test_kids_rotation(user):
    s1 = generate(user["h"], "sleepy", "kids", 3)
    s2 = generate(user["h"], "sleepy", "kids", 3)
    db = _mongo()
    b = [db.scripts.find_one({"id": s["id"]}, {"_id": 0, "brief": 1})["brief"].split("|") for s in (s1, s2)]
    print("BRIEFS", b, s1["title"], "/", s2["title"])
    assert b[0][0] != b[1][0] and b[0][1] != b[1][1]
    assert s1["title"].lower() != s2["title"].lower()
