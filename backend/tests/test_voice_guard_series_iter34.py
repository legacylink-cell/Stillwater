# Iteration 34: Voice usage guard (admin endpoint) + Kids story series (continue_from)
import json
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
ADMIN_TOKEN = "TEST_admin34_token"
USER_TOKEN = open("/tmp/iter34_token").read().strip()
PARENT_ID = "TEST_kids34_parent"
STATE = {}


def h(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


def generate(tok, body):
    r = requests.post(f"{BASE_URL}/api/meditations/generate", headers=h(tok), json=body, stream=True, timeout=180)
    assert r.status_code == 200, r.text
    script = None
    for line in r.iter_lines(decode_unicode=True):
        if line and line.startswith("data: "):
            ev = json.loads(line[6:])
            if ev["type"] == "done":
                script = ev["script"]
            elif ev["type"] == "error":
                pytest.fail(f"generation error {ev}")
    assert script, "no done event"
    return script


# ---- Voice usage guard: admin endpoint ----
class TestVoiceUsage:
    def test_admin_gets_usage(self):
        r = requests.get(f"{BASE_URL}/api/admin/voice-usage", headers=h(ADMIN_TOKEN), timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        print("usage", d)
        for k in ("used", "limit", "tier", "resets_at", "reserve_pct", "narrations_this_cycle"):
            assert k in d
        assert isinstance(d["used"], int) and isinstance(d["limit"], int) and d["limit"] > 0
        assert isinstance(d["narrations_this_cycle"], int)
        assert d["reserve_pct"] == 5.0

    def test_non_admin_403(self):
        r = requests.get(f"{BASE_URL}/api/admin/voice-usage", headers=h(USER_TOKEN), timeout=30)
        assert r.status_code == 403

    def test_password_demo_user_403(self):
        r = requests.get(f"{BASE_URL}/api/admin/voice-usage", headers=h("test_session_token_123"), timeout=30)
        assert r.status_code == 403

    def test_no_auth_401(self):
        r = requests.get(f"{BASE_URL}/api/admin/voice-usage", timeout=30)
        assert r.status_code == 401

    def test_me_is_admin_flag(self):
        a = requests.get(f"{BASE_URL}/api/auth/me", headers=h(ADMIN_TOKEN), timeout=30).json()
        u = requests.get(f"{BASE_URL}/api/auth/me", headers=h(USER_TOKEN), timeout=30).json()
        assert a.get("is_admin") is True
        assert u.get("is_admin") is False


# ---- Kids story series ----
class TestStorySeries:
    def test_chapter2_from_parent(self):
        s = generate(USER_TOKEN, {"mood": "bedtime", "duration_min": 1, "audience": "kids", "continue_from": PARENT_ID})
        print("ch2", s["id"], s["title"], s.get("series_id"), s.get("chapter"))
        STATE["ch2"] = s
        assert s["chapter"] == 2
        assert s["series_id"] == PARENT_ID
        assert s["title"].startswith("Chapter 2:")

    def test_chapter2_persisted(self):
        if "ch2" not in STATE:
            pytest.skip("no ch2")
        r = requests.get(f"{BASE_URL}/api/meditations/{STATE['ch2']['id']}", headers=h(USER_TOKEN), timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["chapter"] == 2 and d["series_id"] == PARENT_ID

    def test_chapter3_keeps_series(self):
        if "ch2" not in STATE:
            pytest.skip("no ch2")
        s = generate(USER_TOKEN, {"mood": "bedtime", "duration_min": 1, "audience": "kids",
                                  "continue_from": STATE["ch2"]["id"]})
        print("ch3", s["id"], s["title"], s.get("series_id"), s.get("chapter"))
        STATE["ch3"] = s
        assert s["chapter"] == 3
        assert s["series_id"] == PARENT_ID
        assert s["title"].startswith("Chapter 3:")

    def test_other_users_script_ignored(self):
        # user_test0001's kids script used as continue_from by TEST user -> normal new story
        s = generate(USER_TOKEN, {"mood": "bedtime", "duration_min": 1, "audience": "kids",
                                  "continue_from": "c0f18e852ad4448b9cd9d7f64fd155a5"})
        print("cross", s["id"], s["title"], s.get("series_id"), s.get("chapter"))
        STATE["cross"] = s
        assert s.get("series_id") is None and s.get("chapter") is None
        assert not s["title"].startswith("Chapter")
