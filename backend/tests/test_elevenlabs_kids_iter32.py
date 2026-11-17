# Iteration 32: ElevenLabs women voices, narration (max 2 EL narrations), kids-story no-repeat briefs.
import json
import os
import time

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
NEW_VOICES = ["natasha", "charlotte", "leona", "mira", "trinity"]
OLD_VOICES = ["coral", "shimmer", "sage", "nova", "alloy"]
STATE = {}


def _mongo():
    env = dict(l.strip().split("=", 1) for l in open("/app/backend/.env") if "=" in l and not l.startswith("#"))
    return MongoClient(env["MONGO_URL"].strip('"'))[env["DB_NAME"].strip('"')]


@pytest.fixture(scope="module")
def user():
    email = f"test_el32_{int(time.time())}@example.com"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"email": email, "password": "TestPass123!", "name": "TEST_EL32"})
    assert r.status_code == 201, r.text
    d = r.json()
    token = d.get("token") or d.get("session_token")
    uid = d["user"]["user_id"]
    h = {"Authorization": f"Bearer {token}"}
    pr = requests.post(f"{BASE_URL}/api/promo/redeem", headers=h, json={"code": "FAMILY2026"})
    assert pr.status_code == 200, pr.text
    open("/tmp/iter32_user.json", "w").write(json.dumps({"token": token, "uid": uid, "email": email}))
    yield {"h": h, "uid": uid, "token": token}
    if os.environ.get("KEEP_TEST_USER") == "1":
        return
    requests.post(f"{BASE_URL}/api/auth/delete-account", headers=h, json={"apple_authorization_code": None})
    db = _mongo()
    n = db.promo_redemptions.delete_many({"user_id": uid, "code": "FAMILY2026"}).deleted_count
    db.promo_codes.update_one({"code": "FAMILY2026"}, {"$inc": {"uses": -n}})


def generate(h, mood, audience, minutes=3):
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


# Voice samples (cached, should not spend EL chars)
@pytest.mark.parametrize("v", NEW_VOICES)
def test_new_voice_sample(v):
    r = requests.get(f"{BASE_URL}/api/voices/{v}/sample.mp3", timeout=120)
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("audio/mpeg")
    assert len(r.content) > 20000
    assert r.content[:3] == b"ID3" or r.content[0] == 0xFF


@pytest.mark.parametrize("v", OLD_VOICES + ["onyx"])
def test_old_voice_rejected(v):
    assert requests.get(f"{BASE_URL}/api/voices/{v}/sample.mp3").status_code == 422


# Kids stories never repeat (3 stories, same mood)
def test_kids_stories_unique(user):
    scripts = [generate(user["h"], "sleepy", "kids") for _ in range(3)]
    titles = [s["title"] for s in scripts]
    print("TITLES:", titles)
    assert len(set(t.lower() for t in titles)) == 3
    db = _mongo()
    briefs = [db.scripts.find_one({"id": s["id"]}, {"_id": 0, "brief": 1}).get("brief") for s in scripts]
    print("BRIEFS:", briefs)
    assert all(briefs) and len(set(briefs)) == 3
    assert all("|" in b for b in briefs)
    STATE["kids_id"] = scripts[0]["id"]


def test_adult_generate(user):
    s = generate(user["h"], "anxious", "adult")
    assert s["audience"] == "adult" and s["title"] and len(s["content"]) > 200
    STATE["adult_id"] = s["id"]


# Narration: exactly 2 ElevenLabs narrations
@pytest.mark.parametrize("key,voice", [("adult_id", "natasha"), ("kids_id", "mira")])
def test_narration(user, key, voice):
    sid = STATE.get(key)
    if not sid:
        pytest.skip("script not generated")
    t = time.time()
    r = requests.post(f"{BASE_URL}/api/meditations/{sid}/audio", params={"voice": voice}, headers=user["h"], timeout=300)
    print(f"{voice} narration took {time.time() - t:.1f}s")
    assert r.status_code == 200, r.text
    assert r.json()["url"] == f"/api/audio/{sid}.mp3?voice={voice}"
    a = requests.get(f"{BASE_URL}{r.json()['url']}", timeout=60)
    assert a.status_code == 200 and a.headers["content-type"].startswith("audio/mpeg")
    print(f"{voice} mp3 bytes={len(a.content)} (~{len(a.content) * 8 / 64000:.0f}s @64kbps)")
    assert len(a.content) > 200000
    # cached: second POST is instant
    t = time.time()
    r2 = requests.post(f"{BASE_URL}/api/meditations/{sid}/audio", params={"voice": voice}, headers=user["h"], timeout=60)
    assert r2.status_code == 200 and time.time() - t < 5


def test_narration_old_voice_422(user):
    sid = STATE.get("adult_id")
    if not sid:
        pytest.skip()
    r = requests.post(f"{BASE_URL}/api/meditations/{sid}/audio", params={"voice": "coral"}, headers=user["h"])
    assert r.status_code == 422
