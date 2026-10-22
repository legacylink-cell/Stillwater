"""Backend tests for iteration 15 — profile usage meter + content report endpoint.

Covers:
- GET /api/usage shape and values
- POST /api/meditations/{id}/report (200 for owner, 404 for other user / unknown, 401 without auth)
- GET /api/legal/terms references the flag icon report
"""
import os
import uuid
from datetime import datetime, timezone

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://app-store-journey-1.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

OWNER_TOKEN = "test_session_token_123"      # user_test0001
OTHER_TOKEN = "test_session_token_456"      # user_test0002
OWNER_UID = "user_test0001"
OTHER_UID = "user_test0002"

MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "test_database")


@pytest.fixture(scope="module")
def db():
    client = MongoClient(MONGO_URL)
    yield client[DB_NAME]
    client.close()


@pytest.fixture
def owner_headers():
    return {"Authorization": f"Bearer {OWNER_TOKEN}", "Content-Type": "application/json"}


@pytest.fixture
def other_headers():
    return {"Authorization": f"Bearer {OTHER_TOKEN}", "Content-Type": "application/json"}


@pytest.fixture
def owner_script(db):
    """Insert a dedicated script owned by OWNER_UID, cleaned up after test."""
    sid = f"TEST_rep_{uuid.uuid4().hex[:10]}"
    doc = {
        "id": sid,
        "user_id": OWNER_UID,
        "mood": "calm",
        "duration_min": 3,
        "title": "TEST_Report Script",
        "content": "Breathe in... breathe out.",
        "audience": "adult",
        "favorite": False,
        "free_try": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "test_cleanup": True,
    }
    db.scripts.insert_one(doc)
    yield sid
    db.scripts.delete_one({"id": sid})
    db.reports.delete_many({"script_id": sid})


# ---------- GET /api/usage ----------

class TestUsage:
    def test_usage_shape_owner(self, owner_headers):
        r = requests.get(f"{API}/usage", headers=owner_headers, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        for k in ("free_tries_used", "free_tries_limit", "month_used", "month_limit", "resets_on"):
            assert k in data, f"missing key {k}"
        assert data["free_tries_limit"] == 3
        assert data["month_limit"] == 30
        assert isinstance(data["month_used"], int) and data["month_used"] >= 0
        # resets_on YYYY-MM-01
        assert data["resets_on"].endswith("-01"), data["resets_on"]
        datetime.fromisoformat(data["resets_on"])  # parseable

    def test_usage_requires_auth(self):
        r = requests.get(f"{API}/usage", timeout=15)
        assert r.status_code == 401

    def test_usage_month_used_matches_mongo(self, db, owner_headers):
        r = requests.get(f"{API}/usage", headers=owner_headers, timeout=15)
        assert r.status_code == 200
        data = r.json()
        now = datetime.now(timezone.utc)
        start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0).isoformat()
        expected = db.scripts.count_documents({"user_id": OWNER_UID, "created_at": {"$gte": start}})
        assert data["month_used"] == expected, f"API {data['month_used']} vs mongo {expected}"


# ---------- POST /api/meditations/{id}/report ----------

class TestReport:
    def test_report_owner_success(self, db, owner_headers, owner_script):
        r = requests.post(f"{API}/meditations/{owner_script}/report", headers=owner_headers, json={}, timeout=15)
        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True}
        # Verify db.reports inserted
        rep = db.reports.find_one({"script_id": owner_script})
        assert rep is not None
        assert rep["user_id"] == OWNER_UID
        assert rep["title"] == "TEST_Report Script"
        # Script flagged reported
        s = db.scripts.find_one({"id": owner_script}, {"_id": 0, "reported": 1})
        assert s and s.get("reported") is True

    def test_report_other_user_404(self, other_headers, owner_script):
        """Non-owner cannot report someone else's script."""
        r = requests.post(f"{API}/meditations/{owner_script}/report", headers=other_headers, json={}, timeout=15)
        assert r.status_code == 404, r.text

    def test_report_unknown_id_404(self, owner_headers):
        r = requests.post(f"{API}/meditations/does_not_exist_xxx/report", headers=owner_headers, json={}, timeout=15)
        assert r.status_code == 404

    def test_report_requires_auth(self, owner_script):
        r = requests.post(f"{API}/meditations/{owner_script}/report", json={}, timeout=15)
        assert r.status_code == 401


# ---------- GET /api/legal/terms ----------

class TestTermsMentionsReport:
    def test_terms_mentions_flag_icon(self):
        r = requests.get(f"{API}/legal/terms", timeout=15)
        assert r.status_code == 200
        html = r.text.lower()
        assert "flag icon" in html, "Terms must mention 'flag icon'"
        assert "report" in html
