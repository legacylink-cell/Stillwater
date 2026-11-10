# Brainwave feature: POST /api/sessions accepts kind 'brainwave'; invalid kind -> 422
import os
import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", os.environ.get("EXPO_BACKEND_URL")).rstrip("/")
TOKEN = "test_session_token_123"
CREATED = []


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json", "Authorization": f"Bearer {TOKEN}"})
    yield s
    # cleanup only ids we created
    if CREATED:
        env = dict(l.strip().split("=", 1) for l in open("/app/backend/.env") if "=" in l)
        mc = MongoClient(env["MONGO_URL"].strip('"'))
        mc[env["DB_NAME"].strip('"')].med_sessions.delete_many({"id": {"$in": CREATED}})


def test_create_brainwave_session_and_list(client):
    r = client.post(f"{BASE_URL}/api/sessions", json={"kind": "brainwave", "title": "TEST_Delta brainwaves", "duration_sec": 75})
    assert r.status_code == 200, r.text
    d = r.json()
    CREATED.append(d["id"])
    assert d["kind"] == "brainwave"
    assert d["duration_sec"] == 75
    assert d["audience"] == "adult"
    assert "_id" not in d
    lst = client.get(f"{BASE_URL}/api/sessions").json()
    assert any(s["id"] == d["id"] and s["kind"] == "brainwave" for s in lst)


def test_stats_still_ok_with_brainwave(client):
    r = client.get(f"{BASE_URL}/api/stats")
    assert r.status_code == 200, r.text
    assert "current_streak" in r.json()


def test_invalid_kind_422(client):
    r = client.post(f"{BASE_URL}/api/sessions", json={"kind": "binaural", "title": "TEST_x", "duration_sec": 60})
    assert r.status_code == 422


def test_unauth_401():
    r = requests.post(f"{BASE_URL}/api/sessions", json={"kind": "brainwave", "title": "TEST_x", "duration_sec": 60})
    assert r.status_code == 401


def test_existing_kinds_still_ok(client):
    for k in ["meditation", "breathing", "ai"]:
        r = client.post(f"{BASE_URL}/api/sessions", json={"kind": k, "title": f"TEST_{k}", "duration_sec": 61})
        assert r.status_code == 200, r.text
        CREATED.append(r.json()["id"])
