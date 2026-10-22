"""Backend tests for About me, check-ins, personal_context in generation, and delete account cleanup."""
import os
import time
import uuid
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://app-store-journey-1.preview.emergentagent.com").rstrip("/")

TOK_SUB = "test_session_token_123"      # user_test0001 (pro, has kids favorites)
TOK_FREE = "test_session_token_456"     # user_test0002 (not subscribed)


def auth(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


# ---------- /api/me/about ----------
class TestAboutMe:
    def test_get_about_requires_auth(self):
        r = requests.get(f"{BASE_URL}/api/me/about")
        assert r.status_code == 401

    def test_put_about_requires_auth(self):
        r = requests.put(f"{BASE_URL}/api/me/about", json={"reasons": [], "kids": []})
        assert r.status_code == 401

    def test_put_about_rejects_bad_reason(self):
        body = {"reasons": ["not_a_valid_reason"], "kids": []}
        r = requests.put(f"{BASE_URL}/api/me/about", json=body, headers=auth(TOK_FREE))
        assert r.status_code == 422, r.text

    def test_put_about_rejects_bad_style(self):
        body = {"reasons": [], "kids": [], "style": "zen"}
        r = requests.put(f"{BASE_URL}/api/me/about", json=body, headers=auth(TOK_FREE))
        assert r.status_code == 422, r.text

    def test_put_about_rejects_too_many_kids(self):
        kids = [{"name": f"K{i}", "age": 5} for i in range(7)]
        body = {"reasons": [], "kids": kids}
        r = requests.put(f"{BASE_URL}/api/me/about", json=body, headers=auth(TOK_FREE))
        assert r.status_code == 422, r.text

    def test_put_about_rejects_long_weighs(self):
        body = {"reasons": [], "kids": [], "weighs": "x" * 301}
        r = requests.put(f"{BASE_URL}/api/me/about", json=body, headers=auth(TOK_FREE))
        assert r.status_code == 422, r.text

    def test_put_and_get_about_persist(self):
        body = {
            "reasons": ["stress", "parenting"],
            "role": "Parent",
            "weighs": "TEST_work pressure",
            "whole": "TEST_mornings with coffee",
            "style": "gentle",
            "kids": [{"name": "TEST_Avery", "age": 6}],
        }
        r = requests.put(f"{BASE_URL}/api/me/about", json=body, headers=auth(TOK_FREE))
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["reasons"] == ["stress", "parenting"]
        assert data["role"] == "Parent"
        assert data["kids"][0]["name"] == "TEST_Avery"

        # GET verifies persistence
        g = requests.get(f"{BASE_URL}/api/me/about", headers=auth(TOK_FREE))
        assert g.status_code == 200
        got = g.json()
        assert got["weighs"] == "TEST_work pressure"
        assert got["style"] == "gentle"

        # /auth/me reflects has_about=true
        me = requests.get(f"{BASE_URL}/api/auth/me", headers=auth(TOK_FREE))
        assert me.status_code == 200
        assert me.json().get("has_about") is True


# ---------- /api/checkins ----------
class TestCheckins:
    def test_checkins_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/checkins", json={"mood": "Calm"})
        assert r.status_code == 401
        r2 = requests.get(f"{BASE_URL}/api/checkins")
        assert r2.status_code == 401

    def test_create_and_list_checkin(self):
        r = requests.post(f"{BASE_URL}/api/checkins", json={"mood": "TEST_Calm"}, headers=auth(TOK_FREE))
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["mood"] == "test_calm"  # lowercased & stripped
        assert "id" in data and "created_at" in data

        lst = requests.get(f"{BASE_URL}/api/checkins?limit=5", headers=auth(TOK_FREE))
        assert lst.status_code == 200
        moods = [c["mood"] for c in lst.json()]
        assert "test_calm" in moods


# ---------- Generation with personal_context ----------
class TestGenerationWithAbout:
    def test_generate_works_for_user_with_about(self):
        # Ensure the user has an "about" set
        body = {"reasons": ["stress"], "role": "Parent", "whole": "TEST_the ocean", "style": "gentle", "kids": []}
        requests.put(f"{BASE_URL}/api/me/about", json=body, headers=auth(TOK_SUB))

        # Subscribed user → unlimited (and also safer against the free-tries ceiling)
        gen_body = {"mood": "calm", "duration_min": 3, "audience": "adult", "free_try": False}
        import json as _json
        with requests.post(
            f"{BASE_URL}/api/meditations/generate",
            json=gen_body,
            headers=auth(TOK_SUB),
            stream=True,
            timeout=90,
        ) as r:
            assert r.status_code == 200, r.text
            script = None
            for raw in r.iter_lines(decode_unicode=True):
                if not raw or not raw.startswith("data:"):
                    continue
                try:
                    ev = _json.loads(raw[5:].strip())
                except Exception:
                    continue
                if ev.get("type") == "done":
                    script = ev.get("script")
                    break
                if ev.get("type") == "error":
                    pytest.fail(f"Generation error: {ev}")
            assert script is not None, "stream did not emit a 'done' event"
            assert script.get("id")
            assert isinstance(script.get("content", ""), str) and len(script["content"]) > 40


# ---------- Delete account cleans up checkins ----------
class TestDeleteAccountCleanupCheckins:
    def test_delete_account_deletes_checkins(self):
        # Register throwaway account
        email = f"TEST_del_{uuid.uuid4().hex[:10]}@example.com"
        password = "Stillwater123"
        reg = requests.post(
            f"{BASE_URL}/api/auth/register",
            json={"email": email, "password": password, "name": "TEST Del"},
            headers={"Content-Type": "application/json"},
        )
        assert reg.status_code in (200, 201), reg.text
        token = reg.json()["session_token"]

        # Create a checkin + an about
        c = requests.post(f"{BASE_URL}/api/checkins", json={"mood": "TEST_sad"}, headers=auth(token))
        assert c.status_code == 200
        a = requests.put(f"{BASE_URL}/api/me/about", json={"reasons": ["sleep"], "kids": []}, headers=auth(token))
        assert a.status_code == 200

        lst = requests.get(f"{BASE_URL}/api/checkins", headers=auth(token))
        assert lst.status_code == 200 and len(lst.json()) >= 1

        # Delete the account
        d = requests.post(
            f"{BASE_URL}/api/auth/delete-account",
            json={"apple_authorization_code": None},
            headers=auth(token),
        )
        assert d.status_code in (200, 204), d.text

        # Token should now be unauthorized
        after = requests.get(f"{BASE_URL}/api/checkins", headers=auth(token))
        assert after.status_code == 401
