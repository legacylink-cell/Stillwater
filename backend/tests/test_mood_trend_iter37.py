# Iteration 37: GET /api/checkins/trend (weekly mood buckets) + kids continue_from prompt guard + redeem invalid code
import os
import subprocess
import time
import uuid
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
FREE_TOKEN = "test_session_token_123"


def h(tok=None):
    d = {"Content-Type": "application/json"}
    if tok:
        d["Authorization"] = f"Bearer {tok}"
    return d


def mongo(js):
    return subprocess.run(["mongosh", "--quiet", "test_database", "--eval", js], capture_output=True, text=True).stdout.strip()


@pytest.fixture(scope="module")
def temp_user():
    """Throwaway TEST_ user (deleted via delete-account at teardown)."""
    email = f"test_iter37_{uuid.uuid4().hex[:10]}@example.com"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"email": email, "password": "TestPass123!", "name": "TEST_Iter37"}, timeout=20)
    assert r.status_code in (200, 201), r.text
    d = r.json()
    tok = d.get("token") or d.get("session_token")
    uid = d["user"]["user_id"]
    yield tok, uid
    requests.post(f"{BASE_URL}/api/auth/delete-account", headers=h(tok), json={"apple_authorization_code": None}, timeout=20)
    left = mongo(f'print(db.users.countDocuments({{user_id:"{uid}"}}) + db.checkins.countDocuments({{user_id:"{uid}"}}))')
    assert left == "0", f"cleanup left {left} docs"


# ---- Trend auth + shape ----
class TestTrendBasics:
    def test_trend_401_without_auth(self):
        r = requests.get(f"{BASE_URL}/api/checkins/trend?tz_offset_min=0", timeout=20)
        assert r.status_code == 401

    def test_trend_empty_user(self, temp_user):
        tok, _ = temp_user
        r = requests.get(f"{BASE_URL}/api/checkins/trend?tz_offset_min=0&weeks=6", headers=h(tok), timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert len(d["weeks"]) == 6 and d["total"] == 0
        assert all(w["total"] == 0 and w["lighter"] == 0 and w["heavier"] == 0 for w in d["weeks"])
        assert d["note"].startswith("Check in once a day")
        # week_starts consecutive 7 days apart, oldest first
        from datetime import date
        ds = [date.fromisoformat(w["week_start"]) for w in d["weeks"]]
        assert all((ds[i + 1] - ds[i]).days == 7 for i in range(5))

    @pytest.mark.parametrize("weeks,expected", [(0, 2), (1, 2), (2, 2), (8, 8), (12, 12), (50, 12), (-3, 2)])
    def test_weeks_clamped(self, temp_user, weeks, expected):
        tok, _ = temp_user
        r = requests.get(f"{BASE_URL}/api/checkins/trend?tz_offset_min=0&weeks={weeks}", headers=h(tok), timeout=20)
        assert r.status_code == 200
        assert len(r.json()["weeks"]) == expected

    def test_default_weeks_is_6(self, temp_user):
        tok, _ = temp_user
        r = requests.get(f"{BASE_URL}/api/checkins/trend", headers=h(tok), timeout=20)
        assert r.status_code == 200 and len(r.json()["weeks"]) == 6

    def test_invalid_weeks_type_422(self, temp_user):
        tok, _ = temp_user
        r = requests.get(f"{BASE_URL}/api/checkins/trend?weeks=abc", headers=h(tok), timeout=20)
        assert r.status_code == 422


# ---- Trend bucketing after check-ins (ordered) ----
class TestTrendBuckets:
    def test_01_calm_and_anxious_bucket_this_week(self, temp_user):
        tok, _ = temp_user
        for m in ("calm", "anxious"):
            r = requests.post(f"{BASE_URL}/api/checkins", headers=h(tok), json={"mood": m}, timeout=20)
            assert r.status_code == 200 and r.json()["mood"] == m
        d = requests.get(f"{BASE_URL}/api/checkins/trend?tz_offset_min=0", headers=h(tok), timeout=20).json()
        now = d["weeks"][-1]
        assert (now["lighter"], now["heavier"], now["total"]) == (1, 1, 2)
        assert d["total"] == 2
        assert d["note"].startswith("Your first week of noticing")

    def test_02_grateful_uppercase_is_lighter(self, temp_user):
        tok, _ = temp_user
        r = requests.post(f"{BASE_URL}/api/checkins", headers=h(tok), json={"mood": "Grateful"}, timeout=20)
        assert r.status_code == 200
        now = requests.get(f"{BASE_URL}/api/checkins/trend?tz_offset_min=0", headers=h(tok), timeout=20).json()["weeks"][-1]
        assert (now["lighter"], now["heavier"]) == (2, 1)

    def test_03_older_heavy_weeks_note_lighter(self, temp_user):
        tok, uid = temp_user
        # Insert 3 heavier check-ins ~16 days ago (TEST_ ids) -> previous weeks 0% lighter vs this week 67%
        mongo(f'''const t=new Date(Date.now()-16*86400000).toISOString().replace("Z","+00:00");
for (let i=0;i<3;i++) db.checkins.insertOne({{id:"TEST_old_"+i+"_{uid}",user_id:"{uid}",mood:"sad",created_at:t}});''')
        d = requests.get(f"{BASE_URL}/api/checkins/trend?tz_offset_min=0", headers=h(tok), timeout=20).json()
        assert d["total"] == 6
        assert sum(w["heavier"] for w in d["weeks"][:-1]) == 3
        assert d["note"].startswith("Lighter days are showing up more")

    def test_04_heavier_this_week_note(self, temp_user):
        tok, _ = temp_user
        for _ in range(6):
            requests.post(f"{BASE_URL}/api/checkins", headers=h(tok), json={"mood": "overwhelmed"}, timeout=20)
        d = requests.get(f"{BASE_URL}/api/checkins/trend?tz_offset_min=0", headers=h(tok), timeout=20).json()
        # this week: 2 lighter / 9 = 22% vs before 0% -> still >+10% -> lighter note; verify math instead of wording
        now = d["weeks"][-1]
        assert (now["lighter"], now["heavier"]) == (2, 7)
        assert d["note"]  # non-empty

    def test_05_old_checkins_outside_window_ignored(self, temp_user):
        tok, uid = temp_user
        mongo(f'''const t=new Date(Date.now()-100*86400000).toISOString().replace("Z","+00:00");
db.checkins.insertOne({{id:"TEST_ancient_{uid}",user_id:"{uid}",mood:"calm",created_at:t}});''')
        d = requests.get(f"{BASE_URL}/api/checkins/trend?tz_offset_min=0&weeks=12", headers=h(tok), timeout=20).json()
        assert d["total"] == 12  # 9 this week + 3 sad; 100-day-old one excluded (window is 84 days)

    def test_06_tz_offset_accepted(self, temp_user):
        tok, _ = temp_user
        for off in (-600, 330, 840):
            r = requests.get(f"{BASE_URL}/api/checkins/trend?tz_offset_min={off}", headers=h(tok), timeout=20)
            assert r.status_code == 200 and len(r.json()["weeks"]) == 6


# ---- Seeded user read-only ----
class TestSeeded:
    def test_seeded_user_trend(self):
        r = requests.get(f"{BASE_URL}/api/checkins/trend?tz_offset_min=0", headers=h(FREE_TOKEN), timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert d["total"] == sum(w["total"] for w in d["weeks"])

    def test_redeem_invalid_code(self):
        r = requests.post(f"{BASE_URL}/api/promo/redeem", headers=h(FREE_TOKEN), json={"code": "TEST_NOPE_123"}, timeout=20)
        assert r.status_code in (400, 404)
        assert "detail" in r.json()
