"""Favorite endpoint & audience filter tests (iteration 6)."""
import json
import os
import time

import pytest
import requests

BASE_URL = ""
for line in open("/app/frontend/.env"):
    if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
        BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
        break

TOKEN_1 = "test_session_token_123"
TOKEN_2 = "test_session_token_456"
AUTH_1 = {"Authorization": f"Bearer {TOKEN_1}"}
AUTH_2 = {"Authorization": f"Bearer {TOKEN_2}"}
JSON_1 = {"Content-Type": "application/json", **AUTH_1}

STATE: dict = {}


def _gen_script(mood: str, duration: int, audience: str, headers) -> str:
    payload = {"mood": mood, "duration_min": duration, "audience": audience}
    with requests.post(
        f"{BASE_URL}/api/meditations/generate",
        json=payload, headers={**headers, "Content-Type": "application/json"},
        stream=True, timeout=90,
    ) as r:
        assert r.status_code == 200, r.text
        start = time.time()
        for raw in r.iter_lines(decode_unicode=True):
            if not raw or not raw.startswith("data: "):
                continue
            msg = json.loads(raw[6:])
            if msg["type"] == "done":
                return msg["script"]["id"]
            if msg["type"] == "error":
                pytest.fail(f"gen error: {msg.get('message')}")
            if time.time() - start > 85:
                pytest.fail("SSE timeout")
    pytest.fail("no done event")


# ---------- Favorite PATCH ----------
class TestFavoriteEndpoint:
    def test_create_kids_script_for_favorite_tests(self):
        STATE["kids_sid"] = _gen_script("sleepy", 1, "kids", AUTH_1)

    def test_favorite_default_false(self):
        sid = STATE["kids_sid"]
        r = requests.get(f"{BASE_URL}/api/meditations/{sid}", headers=AUTH_1, timeout=10)
        assert r.status_code == 200
        assert r.json().get("favorite") is False

    def test_patch_favorite_true(self):
        sid = STATE["kids_sid"]
        r = requests.patch(
            f"{BASE_URL}/api/meditations/{sid}/favorite",
            json={"favorite": True}, headers=JSON_1, timeout=10,
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["id"] == sid
        assert body["favorite"] is True

    def test_favorite_persists_on_get(self):
        sid = STATE["kids_sid"]
        r = requests.get(f"{BASE_URL}/api/meditations/{sid}", headers=AUTH_1, timeout=10)
        assert r.status_code == 200
        assert r.json()["favorite"] is True

    def test_patch_favorite_false(self):
        sid = STATE["kids_sid"]
        r = requests.patch(
            f"{BASE_URL}/api/meditations/{sid}/favorite",
            json={"favorite": False}, headers=JSON_1, timeout=10,
        )
        assert r.status_code == 200
        assert r.json()["favorite"] is False
        # restore to True for subsequent list-filter tests
        r2 = requests.patch(
            f"{BASE_URL}/api/meditations/{sid}/favorite",
            json={"favorite": True}, headers=JSON_1, timeout=10,
        )
        assert r2.status_code == 200
        assert r2.json()["favorite"] is True

    def test_patch_unknown_returns_404(self):
        r = requests.patch(
            f"{BASE_URL}/api/meditations/does_not_exist_abc/favorite",
            json={"favorite": True}, headers=JSON_1, timeout=10,
        )
        assert r.status_code == 404

    def test_patch_other_user_returns_404(self):
        sid = STATE["kids_sid"]  # owned by user_test0001
        # user_test0002 should get 404 (not another user's data)
        r = requests.patch(
            f"{BASE_URL}/api/meditations/{sid}/favorite",
            json={"favorite": True},
            headers={"Content-Type": "application/json", **AUTH_2}, timeout=10,
        )
        assert r.status_code == 404

    def test_patch_requires_auth(self):
        sid = STATE["kids_sid"]
        r = requests.patch(
            f"{BASE_URL}/api/meditations/{sid}/favorite",
            json={"favorite": True},
            headers={"Content-Type": "application/json"}, timeout=10,
        )
        assert r.status_code == 401


# ---------- audience + favorite filter ----------
class TestListFilters:
    def test_create_adult_script(self):
        STATE["adult_sid"] = _gen_script("calm", 1, "adult", AUTH_1)

    def test_kids_favorite_only(self):
        r = requests.get(
            f"{BASE_URL}/api/meditations?audience=kids&favorite=true",
            headers=AUTH_1, timeout=10,
        )
        assert r.status_code == 200
        rows = r.json()
        assert isinstance(rows, list)
        assert len(rows) > 0
        for row in rows:
            assert row["audience"] == "kids", row
            assert row["favorite"] is True, row
        ids = [r["id"] for r in rows]
        assert STATE["kids_sid"] in ids

    def test_adult_excludes_kids(self):
        r = requests.get(f"{BASE_URL}/api/meditations?audience=adult", headers=AUTH_1, timeout=10)
        assert r.status_code == 200
        rows = r.json()
        for row in rows:
            assert row["audience"] != "kids", row
        ids = [r["id"] for r in rows]
        assert STATE["kids_sid"] not in ids
        assert STATE["adult_sid"] in ids

    def test_kids_audience_only(self):
        r = requests.get(f"{BASE_URL}/api/meditations?audience=kids", headers=AUTH_1, timeout=10)
        assert r.status_code == 200
        for row in r.json():
            assert row["audience"] == "kids"

    def test_scripts_include_favorite_field(self):
        r = requests.get(f"{BASE_URL}/api/meditations", headers=AUTH_1, timeout=10)
        assert r.status_code == 200
        rows = r.json()
        assert len(rows) > 0
        for row in rows:
            assert "favorite" in row, row
            assert isinstance(row["favorite"], bool)
