"""Kids audience and session tests (iteration 4)."""
import json
import os
import time

import pytest
import requests

BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL") or "").rstrip("/")
if not BASE_URL:
    for line in open("/app/frontend/.env"):
        if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
            break

TOKEN = "test_session_token_123"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
JSON_HDR = {"Content-Type": "application/json", **AUTH}

KIDS_SCRIPT_ID: list[str] = []


# ---------- Kids SSE generate ----------
class TestKidsGenerate:
    def test_kids_generate_streams_and_persists(self):
        payload = {"mood": "bedtime", "duration_min": 3, "audience": "kids"}
        with requests.post(
            f"{BASE_URL}/api/meditations/generate",
            json=payload, headers=JSON_HDR, stream=True, timeout=90,
        ) as r:
            assert r.status_code == 200, r.text
            assert "text/event-stream" in r.headers.get("content-type", "")
            delta_count = 0
            final_script = None
            start = time.time()
            for raw in r.iter_lines(decode_unicode=True):
                if not raw or not raw.startswith("data: "):
                    continue
                msg = json.loads(raw[6:])
                if msg["type"] == "delta":
                    delta_count += 1
                elif msg["type"] == "done":
                    final_script = msg["script"]
                    break
                elif msg["type"] == "error":
                    pytest.fail(f"stream error: {msg.get('message')}")
                if time.time() - start > 85:
                    pytest.fail("SSE stream exceeded 85s without done")
            assert delta_count > 0
            assert final_script is not None
            assert final_script["audience"] == "kids", f"expected audience=kids, got {final_script.get('audience')}"
            assert final_script["mood"] == "bedtime"
            assert final_script["duration_min"] == 3
            assert len(final_script["content"]) > 20
            KIDS_SCRIPT_ID.append(final_script["id"])

    def test_kids_script_persisted_with_audience(self):
        if not KIDS_SCRIPT_ID:
            pytest.skip("no kids script")
        sid = KIDS_SCRIPT_ID[-1]
        r = requests.get(f"{BASE_URL}/api/meditations/{sid}", headers=AUTH, timeout=10)
        assert r.status_code == 200
        body = r.json()
        assert body["id"] == sid
        assert body["audience"] == "kids"

    def test_adult_generate_default_audience(self):
        """Backwards-compat: no audience field defaults to adult."""
        payload = {"mood": "focused", "duration_min": 1}
        with requests.post(
            f"{BASE_URL}/api/meditations/generate",
            json=payload, headers=JSON_HDR, stream=True, timeout=90,
        ) as r:
            assert r.status_code == 200
            final_script = None
            start = time.time()
            for raw in r.iter_lines(decode_unicode=True):
                if not raw or not raw.startswith("data: "):
                    continue
                msg = json.loads(raw[6:])
                if msg["type"] == "done":
                    final_script = msg["script"]
                    break
                if time.time() - start > 85:
                    pytest.fail("adult SSE timed out")
            assert final_script is not None
            assert final_script.get("audience") == "adult"


# ---------- Kids sessions ----------
class TestKidsSessions:
    def test_create_kids_meditation_session(self):
        payload = {"kind": "meditation", "title": "TEST_kids_story", "duration_sec": 180, "audience": "kids"}
        r = requests.post(f"{BASE_URL}/api/sessions", json=payload, headers=JSON_HDR, timeout=10)
        assert r.status_code == 200, r.text
        doc = r.json()
        assert doc["audience"] == "kids"
        assert doc["kind"] == "meditation"
        # read back
        r2 = requests.get(f"{BASE_URL}/api/sessions", headers=AUTH, timeout=10)
        assert r2.status_code == 200
        row = next((x for x in r2.json() if x["id"] == doc["id"]), None)
        assert row is not None
        assert row["audience"] == "kids"

    def test_create_kids_breathing_session(self):
        payload = {"kind": "breathing", "title": "TEST_kids_balloon", "duration_sec": 35, "audience": "kids"}
        r = requests.post(f"{BASE_URL}/api/sessions", json=payload, headers=JSON_HDR, timeout=10)
        assert r.status_code == 200, r.text
        assert r.json()["audience"] == "kids"

    def test_default_audience_adult(self):
        payload = {"kind": "meditation", "title": "TEST_adult_default", "duration_sec": 60}
        r = requests.post(f"{BASE_URL}/api/sessions", json=payload, headers=JSON_HDR, timeout=10)
        assert r.status_code == 200
        assert r.json()["audience"] == "adult"

    def test_invalid_audience_rejected(self):
        payload = {"kind": "meditation", "title": "TEST_bad", "duration_sec": 60, "audience": "teen"}
        r = requests.post(f"{BASE_URL}/api/sessions", json=payload, headers=JSON_HDR, timeout=10)
        assert r.status_code == 422


# ---------- Kids TTS ----------
class TestKidsTTS:
    def test_kids_tts_endpoint_returns_url(self):
        if not KIDS_SCRIPT_ID:
            pytest.skip("no kids script")
        sid = KIDS_SCRIPT_ID[-1]
        r = requests.post(f"{BASE_URL}/api/meditations/{sid}/audio", headers=AUTH, timeout=180)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body.get("url") == f"/api/audio/{sid}.mp3"
        # fetch audio
        r2 = requests.get(f"{BASE_URL}{body['url']}", timeout=30)
        assert r2.status_code == 200
        assert r2.headers.get("content-type", "").startswith("audio/mpeg")
        assert len(r2.content) > 10_000
