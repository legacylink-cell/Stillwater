"""Iteration 19: server Premium check fallback (no REVENUECAT_SECRET_API_KEY), favourites replay, sessions/stats.

Uses a throwaway TEST_ account (registered here, deleted via /api/auth/delete-account at the end).
Dummy scripts are inserted straight into Mongo for that user so caps can be reached without LLM calls.
"""
import os
import uuid
from datetime import datetime, timezone

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]


@pytest.fixture(scope="module")
def db():
    cli = MongoClient(MONGO_URL)
    yield cli[DB_NAME]
    cli.close()


@pytest.fixture(scope="module")
def user(db):
    email = f"test_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_Premium", "email": email, "password": "Stillwater123"})
    assert r.status_code == 201, r.text
    data = r.json()
    token = data.get("session_token") or data.get("token")
    uid = data["user"]["user_id"]
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    yield {"s": s, "uid": uid, "token": token}
    d = s.post(f"{BASE_URL}/api/auth/delete-account", json={"apple_authorization_code": None})
    print("cleanup delete-account:", d.status_code)


def _insert(db, uid, free_try=False, favorite=False, n=1):
    ids = []
    for _ in range(n):
        sid = uuid.uuid4().hex
        db.scripts.insert_one({"id": sid, "user_id": uid, "mood": "calm", "duration_min": 1, "title": "TEST_script",
                               "content": "TEST content line one.\nLine two.", "audience": "adult", "favorite": favorite,
                               "free_try": free_try, "created_at": datetime.now(timezone.utc).isoformat()})
        ids.append(sid)
    return ids


GEN = {"mood": "calm", "duration_min": 1}


# Usage baseline for fresh account
def test_usage_fresh(user):
    r = user["s"].get(f"{BASE_URL}/api/usage")
    assert r.status_code == 200
    u = r.json()
    assert u["free_tries_used"] == 0 and u["month_used"] == 0 and u["free_tries_limit"] == 3 and u["month_limit"] == 30


# Generate (one real LLM call) with free_try true under limit -> stream ok + script saved with free_try=True
def test_generate_free_try_under_limit_streams(user):
    r = user["s"].post(f"{BASE_URL}/api/meditations/generate", json={**GEN, "free_try": True}, stream=True, timeout=180)
    assert r.status_code == 200
    done = None
    import json
    for line in r.iter_lines(decode_unicode=True):
        if line and line.startswith("data: "):
            ev = json.loads(line[6:])
            if ev["type"] == "done":
                done = ev["script"]
                break
            if ev["type"] == "error":
                pytest.fail(f"stream error {ev}")
    assert done and done["free_try"] is True and done["content"]
    u = user["s"].get(f"{BASE_URL}/api/usage").json()
    assert u["free_tries_used"] == 1 and u["month_used"] == 1
    user["generated_id"] = done["id"]


# free_try=True with 3 free tries used -> 402
def test_generate_free_try_exhausted_402(user, db):
    _insert(db, user["uid"], free_try=True, n=2)  # 1 real + 2 dummy = 3
    r = user["s"].post(f"{BASE_URL}/api/meditations/generate", json={**GEN, "free_try": True})
    assert r.status_code == 402
    assert "free meditations" in r.json()["detail"]


# Without RC key, client flag free_try=False falls back -> not blocked by 402 (check status only, close immediately)
def test_generate_no_free_try_not_402(user):
    r = user["s"].post(f"{BASE_URL}/api/meditations/generate", json={**GEN, "free_try": False}, stream=True, timeout=30)
    status = r.status_code
    r.close()  # close before reading so no script is persisted (stream aborted)
    assert status == 200


# Monthly cap 30 -> 429 regardless of free_try
def test_generate_monthly_cap_429(user, db):
    used = user["s"].get(f"{BASE_URL}/api/usage").json()["month_used"]
    _insert(db, user["uid"], n=max(0, 30 - used))
    assert user["s"].get(f"{BASE_URL}/api/usage").json()["month_used"] >= 30
    for ft in (False, True):
        r = user["s"].post(f"{BASE_URL}/api/meditations/generate", json={**GEN, "free_try": ft})
        assert r.status_code == 429
        assert "30" in r.json()["detail"]


# Favourite toggle + list filter + replay via GET does not change month_used
def test_favorite_and_replay_no_credit(user, db):
    sid = _insert(db, user["uid"], n=1)[0]
    before = user["s"].get(f"{BASE_URL}/api/usage").json()
    r = user["s"].patch(f"{BASE_URL}/api/meditations/{sid}/favorite", json={"favorite": True})
    assert r.status_code == 200 and r.json()["favorite"] is True
    favs = user["s"].get(f"{BASE_URL}/api/meditations?audience=adult&favorite=true").json()
    assert sid in [f["id"] for f in favs] and all(f["favorite"] for f in favs)
    nonfav = user["s"].get(f"{BASE_URL}/api/meditations?audience=adult&favorite=false").json()
    assert sid not in [f["id"] for f in nonfav]
    for _ in range(2):
        g = user["s"].get(f"{BASE_URL}/api/meditations/{sid}")
        assert g.status_code == 200 and g.json()["id"] == sid
        p = user["s"].post(f"{BASE_URL}/api/sessions", json={"kind": "ai", "title": "TEST_replay", "duration_sec": 60, "script_id": sid, "audience": "adult"})
        assert p.status_code == 200
    after = user["s"].get(f"{BASE_URL}/api/usage").json()
    assert after["month_used"] == before["month_used"] and after["free_tries_used"] == before["free_tries_used"]
    off = user["s"].patch(f"{BASE_URL}/api/meditations/{sid}/favorite", json={"favorite": False})
    assert off.json()["favorite"] is False


# Favourite on other user's / missing script -> 404
def test_favorite_404(user):
    r = user["s"].patch(f"{BASE_URL}/api/meditations/nonexistent123/favorite", json={"favorite": True})
    assert r.status_code == 404


# Stats count sessions (badges thresholds depend on this)
def test_stats_total_sessions(user):
    st = user["s"].get(f"{BASE_URL}/api/stats?tz_offset_min=0").json()
    assert st["total_sessions"] == 2 and st["total_minutes"] == 2


# Generate without auth -> 401
def test_generate_unauth():
    r = requests.post(f"{BASE_URL}/api/meditations/generate", json=GEN)
    assert r.status_code == 401
