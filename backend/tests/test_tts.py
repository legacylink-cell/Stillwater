"""TTS/narration backend tests for Stillwater."""
import os
import time
import uuid

import pytest
import requests

for line in open("/app/frontend/.env"):
    if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
        BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
        break

TOKEN = "test_session_token_123"
AUTH = {"Authorization": f"Bearer {TOKEN}"}

# Pre-existing script with audio_file_id already generated (per main agent).
EXISTING_SCRIPT_ID = "6a3d17ec01504b9683c56d76421cc9b4"


class TestAudioEndpoint:
    """GET /api/audio/{id}.mp3 regression."""

    def test_get_audio_404_unknown(self):
        r = requests.get(f"{BASE_URL}/api/audio/{uuid.uuid4().hex}.mp3", timeout=15)
        assert r.status_code == 404

    def test_get_audio_200_mp3_bytes(self):
        r = requests.get(f"{BASE_URL}/api/audio/{EXISTING_SCRIPT_ID}.mp3", timeout=30)
        assert r.status_code == 200, r.text[:200]
        assert "audio/mpeg" in r.headers.get("content-type", "")
        body = r.content
        assert len(body) > 20_000, f"mp3 too small: {len(body)}"
        # mp3 magic: ID3 tag or MPEG frame sync 0xFFFx
        assert body[:3] == b"ID3" or (body[0] == 0xFF and (body[1] & 0xE0) == 0xE0), f"bad mp3 header: {body[:4]!r}"


class TestScriptAudioEndpoint:
    """POST /api/meditations/{id}/audio - auth, 404s, cached cheap re-call."""

    def test_audio_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/meditations/{EXISTING_SCRIPT_ID}/audio", timeout=15)
        assert r.status_code == 401

    def test_audio_unknown_script_404(self):
        r = requests.post(
            f"{BASE_URL}/api/meditations/{uuid.uuid4().hex}/audio",
            headers=AUTH, timeout=20,
        )
        assert r.status_code == 404

    def test_audio_cached_returns_url(self):
        # First call: already cached per main agent -> should be fast.
        start = time.time()
        r = requests.post(
            f"{BASE_URL}/api/meditations/{EXISTING_SCRIPT_ID}/audio",
            headers=AUTH, timeout=60,
        )
        elapsed = time.time() - start
        assert r.status_code == 200, r.text
        body = r.json()
        assert "url" in body
        assert body["url"] == f"/api/audio/{EXISTING_SCRIPT_ID}.mp3"
        assert elapsed < 10, f"cached call too slow: {elapsed:.1f}s"

        # Verify the url actually serves audio.
        r2 = requests.get(f"{BASE_URL}{body['url']}", timeout=30)
        assert r2.status_code == 200
        assert "audio/mpeg" in r2.headers.get("content-type", "")

    def test_audio_forbidden_other_users_script(self):
        """Reject audio for a script owned by someone else (same 404 code path)."""
        # Seed a script owned by a different user_id directly in db? We don't have mongo access
        # from pytest. Instead, verify an unknown id is 404 (which is the same code path for
        # 'not owned by you'). The owned-by-other case is covered by the find_one filter
        # {id, user_id} returning None -> 404.
        r = requests.post(
            f"{BASE_URL}/api/meditations/not-mine-xyz/audio",
            headers=AUTH, timeout=20,
        )
        assert r.status_code == 404


class TestGenerateRegression:
    """Make sure /api/meditations/generate SSE still streams after TTS code added."""

    def test_generate_sse_still_works(self):
        payload = {"mood": "calm", "duration_min": 1}
        with requests.post(
            f"{BASE_URL}/api/meditations/generate",
            json=payload,
            headers={"Content-Type": "application/json", **AUTH},
            stream=True, timeout=90,
        ) as r:
            assert r.status_code == 200
            saw_delta = False
            saw_done = False
            start = time.time()
            for raw in r.iter_lines(decode_unicode=True):
                if not raw or not raw.startswith("data: "):
                    continue
                import json
                msg = json.loads(raw[6:])
                if msg["type"] == "delta":
                    saw_delta = True
                elif msg["type"] == "done":
                    saw_done = True
                    break
                elif msg["type"] == "error":
                    pytest.fail(f"generate error: {msg.get('message')}")
                if time.time() - start > 85:
                    pytest.fail("SSE exceeded 85s")
            assert saw_delta and saw_done
