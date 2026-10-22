"""Premium Relaunch tests: /api/usage, free-try 402 gate, monthly 429 cap, legal/terms copy.

Uses the seeded non-subscribed token (test_session_token_456 -> user_test0002) and manipulates
db.scripts directly to reach caps without burning real AI calls. All inserted dummy scripts are
tagged test_cleanup=True and removed in teardown.
"""
import os
import uuid
from datetime import datetime, timezone

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") if os.environ.get("EXPO_PUBLIC_BACKEND_URL") else "https://app-store-journey-1.preview.emergentagent.com"
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "test_database")
FREE_USER_TOKEN = "test_session_token_456"
FREE_USER_ID = "user_test0002"


@pytest.fixture(scope="module")
def db():
    cli = MongoClient(MONGO_URL)
    yield cli[DB_NAME]
    cli.close()


@pytest.fixture
def client():
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {FREE_USER_TOKEN}", "Content-Type": "application/json"})
    return s


@pytest.fixture(autouse=True)
def cleanup(db):
    yield
    db.scripts.delete_many({"user_id": FREE_USER_ID, "test_cleanup": True})


def _insert_dummy(db, free_try: bool = False, created_at=None, audience: str = "adult"):
    doc = {
        "id": uuid.uuid4().hex,
        "user_id": FREE_USER_ID,
        "mood": "test",
        "duration_min": 3,
        "title": "TEST script",
        "content": "test content",
        "audience": audience,
        "favorite": False,
        "free_try": free_try,
        "created_at": (created_at or datetime.now(timezone.utc)).isoformat(),
        "test_cleanup": True,
    }
    db.scripts.insert_one(doc)
    return doc


# ---------- /api/usage ----------
class TestUsage:
    def test_usage_requires_auth(self):
        r = requests.get(f"{BASE_URL}/api/usage")
        assert r.status_code == 401

    def test_usage_shape_and_defaults(self, client, db):
        # ensure clean baseline for this user
        db.scripts.delete_many({"user_id": FREE_USER_ID})
        r = client.get(f"{BASE_URL}/api/usage")
        assert r.status_code == 200
        data = r.json()
        assert data["free_tries_limit"] == 3
        assert data["month_limit"] == 30
        assert data["free_tries_used"] == 0
        assert data["month_used"] == 0
        # resets_on is first of next month, ISO date (YYYY-MM-DD)
        assert len(data["resets_on"]) == 10 and data["resets_on"].endswith("-01")

    def test_usage_counts_free_tries_and_month(self, client, db):
        db.scripts.delete_many({"user_id": FREE_USER_ID})
        _insert_dummy(db, free_try=True)
        _insert_dummy(db, free_try=True)
        _insert_dummy(db, free_try=False)
        r = client.get(f"{BASE_URL}/api/usage")
        data = r.json()
        assert data["free_tries_used"] == 2
        assert data["month_used"] == 3


# ---------- 402 free-try gate ----------
class TestFreeTryGate:
    def test_402_when_three_free_tries_used(self, client, db):
        db.scripts.delete_many({"user_id": FREE_USER_ID})
        for _ in range(3):
            _insert_dummy(db, free_try=True)
        r = client.post(f"{BASE_URL}/api/meditations/generate",
                        json={"mood": "calm", "duration_min": 3, "audience": "adult", "free_try": True})
        assert r.status_code == 402
        body = r.json()
        assert "free meditations" in body["detail"].lower() or "premium" in body["detail"].lower()


# ---------- 429 monthly cap ----------
class TestMonthlyCap:
    def test_429_when_thirty_scripts_this_month(self, client, db):
        db.scripts.delete_many({"user_id": FREE_USER_ID})
        for _ in range(30):
            _insert_dummy(db, free_try=False)
        # free_try=False so free-try gate is not triggered; monthly cap should still fire
        r = client.post(f"{BASE_URL}/api/meditations/generate",
                        json={"mood": "calm", "duration_min": 3, "audience": "adult", "free_try": False})
        assert r.status_code == 429
        detail = r.json()["detail"]
        assert "30" in detail
        # gentle, non-shouty copy
        assert "saved" in detail.lower() or "refresh" in detail.lower()

    def test_429_also_fires_for_kids_audience(self, client, db):
        db.scripts.delete_many({"user_id": FREE_USER_ID})
        for _ in range(30):
            _insert_dummy(db, free_try=False, audience="kids")
        r = client.post(f"{BASE_URL}/api/meditations/generate",
                        json={"mood": "bedtime", "duration_min": 3, "audience": "kids", "free_try": False})
        assert r.status_code == 429


# ---------- Legal copy ----------
class TestLegalTerms:
    def test_terms_mentions_fair_use_and_30(self):
        r = requests.get(f"{BASE_URL}/api/legal/terms")
        assert r.status_code == 200
        text = r.text
        assert "Fair use" in text
        assert "30 new AI meditations" in text
        assert "3 AI meditations" in text  # free tier copy
