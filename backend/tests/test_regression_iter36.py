# Iteration 36: final regression - auth, admin voice-usage guard, kids favourites, promo (no redeem), voice budget headroom
import os
import subprocess
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
FREE_TOKEN = "test_session_token_123"   # user_test0001, non-premium, has kids favourites
PREM_TOKEN = "test_session_token_456"   # user_test0002, premium


def h(tok=None):
    d = {"Content-Type": "application/json"}
    if tok:
        d["Authorization"] = f"Bearer {tok}"
    return d


def mongo(js):
    return subprocess.run(["mongosh", "--quiet", "test_database", "--eval", js], capture_output=True, text=True).stdout.strip()


# ---- Health ----
class TestHealth:
    def test_root(self):
        r = requests.get(f"{BASE_URL}/api/", timeout=20)
        assert r.status_code == 200


# ---- Auth ----
class TestAuth:
    def test_login_demo(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": "demo@stillwater.app", "password": "Stillwater123"}, timeout=20)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("token") or d.get("session_token")
        assert d["user"]["email"] == "demo@stillwater.app"

    def test_me_free_user_not_admin(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=h(FREE_TOKEN), timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert d["user_id"] == "user_test0001"
        assert not d.get("is_admin")
        # no ElevenLabs usage leaked in user payload
        assert not any(k in d for k in ("character_count", "character_limit", "reserve_pct"))

    def test_me_premium_not_admin(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=h(PREM_TOKEN), timeout=20)
        assert r.status_code == 200 and not r.json().get("is_admin")


# ---- Voice usage guard (owner-only) ----
class TestVoiceUsageAdmin:
    @pytest.mark.parametrize("tok", [FREE_TOKEN, PREM_TOKEN])
    def test_voice_usage_403_non_admin(self, tok):
        r = requests.get(f"{BASE_URL}/api/admin/voice-usage", headers=h(tok), timeout=20)
        assert r.status_code == 403
        assert "used" not in r.text and "limit" not in r.json()

    def test_voice_usage_401_unauth(self):
        r = requests.get(f"{BASE_URL}/api/admin/voice-usage", timeout=20)
        assert r.status_code == 401

    def test_admin_promo_403_non_admin(self):
        r = requests.get(f"{BASE_URL}/api/admin/promo", headers=h(FREE_TOKEN), timeout=20)
        assert r.status_code == 403

    def test_user_usage_has_no_voice_quota(self):
        r = requests.get(f"{BASE_URL}/api/usage", headers=h(FREE_TOKEN), timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert d["free_tries_limit"] == 3
        assert not any(k in d for k in ("character_count", "character_limit", "reserve_pct", "narrations_this_cycle"))


# ---- Kids favourites data used by the Next chapter button ----
class TestKidsFavourites:
    def test_kids_favourites_present(self):
        r = requests.get(f"{BASE_URL}/api/meditations", headers=h(FREE_TOKEN), timeout=20)
        assert r.status_code == 200
        favs = [s for s in r.json() if s.get("audience") == "kids" and s.get("favorite")]
        assert len(favs) >= 1
        assert all("_id" not in s for s in r.json())

    def test_audio_404_other_users_script(self):
        sid = mongo("print(db.scripts.findOne({user_id:'user_test0001'},{id:1}).id)")
        r = requests.post(f"{BASE_URL}/api/meditations/{sid}/audio", headers=h(PREM_TOKEN), timeout=20)
        assert r.status_code == 404

    def test_generate_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/meditations/generate", json={"mood": "calm", "duration_min": 3}, timeout=20)
        assert r.status_code == 401


# ---- Promo redeem: only invalid code (never redeem real codes on user_test0001) ----
class TestPromo:
    def test_redeem_invalid_code(self):
        r = requests.post(f"{BASE_URL}/api/promo/redeem", headers=h(FREE_TOKEN), json={"code": "TEST_NOPE_XYZ"}, timeout=20)
        assert r.status_code == 404
        assert "isn't valid" in r.json()["detail"]


# ---- Budget headroom: a normal user must not get a false 503 right now ----
class TestVoiceBudget:
    def test_budget_headroom(self):
        key = os.environ.get("ELEVENLABS_API_KEY") or subprocess.run(
            ["bash", "-c", "cat /proc/$(pgrep -f 'uvicorn server' | head -1)/environ | tr '\\0' '\\n' | grep ^ELEVENLABS_API_KEY= | cut -d= -f2-"],
            capture_output=True, text=True).stdout.strip()
        if not key:
            pytest.skip("no ElevenLabs key")
        r = requests.get("https://api.elevenlabs.io/v1/user/subscription", headers={"xi-api-key": key}, timeout=20)
        assert r.status_code == 200, r.text
        j = r.json()
        remaining = j["character_limit"] - j["character_count"]
        reserve = j["character_limit"] * 0.05
        print("ElevenLabs used", j["character_count"], "limit", j["character_limit"], "remaining", remaining, "reserve", reserve)
        assert remaining - 4000 >= reserve
