"""Backend regression tests for Stillwater meditation app."""
import json
import os
import time

import pytest
import requests

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") if os.environ.get("EXPO_PUBLIC_BACKEND_URL") else None
if not BASE_URL:
    # Fall back to frontend/.env value
    for line in open("/app/frontend/.env"):
        if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
            break

TOKEN = "test_session_token_123"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
JSON_HDR = {"Content-Type": "application/json", **AUTH}

CREATED_SESSIONS: list[str] = []
CREATED_SCRIPTS: list[str] = []


# ---------- Auth ----------
class TestAuth:
    def test_me_requires_token(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", timeout=10)
        assert r.status_code == 401

    def test_me_with_token(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=AUTH, timeout=10)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["user_id"] == "user_test0001"
        assert body["email"] == "test.user@example.com"
        assert "name" in body

    def test_session_invalid_session_id(self):
        r = requests.post(
            f"{BASE_URL}/api/auth/session",
            json={"session_id": "obviously-not-valid-xyz"},
            timeout=15,
        )
        assert r.status_code == 401


# ---------- Sessions ----------
class TestSessions:
    def test_create_session_requires_auth(self):
        r = requests.post(
            f"{BASE_URL}/api/sessions",
            json={"kind": "meditation", "title": "x", "duration_sec": 60},
            timeout=10,
        )
        assert r.status_code == 401

    def test_create_meditation_session_and_list(self):
        payload = {"kind": "meditation", "title": "TEST_meditation", "duration_sec": 120}
        r = requests.post(f"{BASE_URL}/api/sessions", json=payload, headers=JSON_HDR, timeout=10)
        assert r.status_code == 200, r.text
        doc = r.json()
        assert doc["kind"] == "meditation"
        assert doc["duration_sec"] == 120
        assert doc["title"] == "TEST_meditation"
        assert doc["user_id"] == "user_test0001"
        assert "id" in doc and "completed_at" in doc
        CREATED_SESSIONS.append(doc["id"])

        # verify list contains it, sorted desc
        r2 = requests.get(f"{BASE_URL}/api/sessions", headers=AUTH, timeout=10)
        assert r2.status_code == 200
        rows = r2.json()
        assert any(x["id"] == doc["id"] for x in rows)
        # verify sorted descending
        times = [x["completed_at"] for x in rows]
        assert times == sorted(times, reverse=True)

    def test_create_breathing_session(self):
        payload = {"kind": "breathing", "title": "TEST_box_breath", "duration_sec": 45}
        r = requests.post(f"{BASE_URL}/api/sessions", json=payload, headers=JSON_HDR, timeout=10)
        assert r.status_code == 200
        CREATED_SESSIONS.append(r.json()["id"])

    def test_create_session_invalid_kind(self):
        r = requests.post(
            f"{BASE_URL}/api/sessions",
            json={"kind": "invalid", "title": "x", "duration_sec": 60},
            headers=JSON_HDR, timeout=10,
        )
        assert r.status_code == 422


# ---------- Stats ----------
class TestStats:
    def test_stats_requires_auth(self):
        r = requests.get(f"{BASE_URL}/api/stats?tz_offset_min=0", timeout=10)
        assert r.status_code == 401

    def test_stats_fields(self):
        r = requests.get(f"{BASE_URL}/api/stats?tz_offset_min=0", headers=AUTH, timeout=10)
        assert r.status_code == 200
        body = r.json()
        for key in ("current_streak", "longest_streak", "total_minutes", "total_sessions", "today_done"):
            assert key in body
        assert isinstance(body["current_streak"], int)
        assert isinstance(body["today_done"], bool)
        # we created sessions today, so today_done must be True
        assert body["today_done"] is True
        assert body["total_sessions"] >= 2


# ---------- Meditations (AI, SSE) ----------
class TestMeditations:
    def test_generate_sse_stream(self):
        payload = {"mood": "anxious", "duration_min": 3}
        with requests.post(
            f"{BASE_URL}/api/meditations/generate",
            json=payload, headers=JSON_HDR, stream=True, timeout=90,
        ) as r:
            assert r.status_code == 200, r.text
            assert "text/event-stream" in r.headers.get("content-type", "")
            delta_count = 0
            final_script = None
            got_error = None
            start = time.time()
            for raw in r.iter_lines(decode_unicode=True):
                if not raw:
                    continue
                if not raw.startswith("data: "):
                    continue
                msg = json.loads(raw[6:])
                if msg["type"] == "delta":
                    delta_count += 1
                elif msg["type"] == "done":
                    final_script = msg["script"]
                    break
                elif msg["type"] == "error":
                    got_error = msg.get("message")
                    break
                if time.time() - start > 85:
                    pytest.fail("SSE stream exceeded 85s without done")
            assert got_error is None, f"stream error: {got_error}"
            assert delta_count > 0, "expected at least one delta event"
            assert final_script is not None, "expected done event"
            for k in ("id", "mood", "duration_min", "title", "content", "user_id"):
                assert k in final_script
            assert final_script["mood"] == "anxious"
            assert final_script["duration_min"] == 3
            assert len(final_script["content"]) > 20
            CREATED_SCRIPTS.append(final_script["id"])

    def test_get_meditation_by_id(self):
        if not CREATED_SCRIPTS:
            pytest.skip("no script was generated")
        sid = CREATED_SCRIPTS[-1]
        r = requests.get(f"{BASE_URL}/api/meditations/{sid}", headers=AUTH, timeout=10)
        assert r.status_code == 200
        body = r.json()
        assert body["id"] == sid
        assert body["user_id"] == "user_test0001"

    def test_get_meditation_unknown_id_404(self):
        r = requests.get(f"{BASE_URL}/api/meditations/doesnotexist123", headers=AUTH, timeout=10)
        assert r.status_code == 404


# ---------- Cleanup ----------
@pytest.fixture(scope="session", autouse=True)
def cleanup():
    yield
    # best-effort cleanup via mongo isn't available here; test data uses TEST_ prefix for easy
    # manual cleanup. Session docs remain to validate persistence.
