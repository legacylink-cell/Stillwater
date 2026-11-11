# Promo code redemption tests: auth, case/space handling, duplicate, invalid, /auth/me, premium in generation
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
CREATED = []  # (token, user_id)


def register():
    email = f"TEST_promo_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{API}/auth/register", json={"name": "TEST Promo", "email": email, "password": "Stillwater123"}, timeout=20)
    assert r.status_code == 201, r.text
    d = r.json()
    CREATED.append((d["session_token"], d["user"]["user_id"]))
    return d["session_token"], d["user"]


def h(tok):
    return {"Authorization": f"Bearer {tok}"}


def parse(s):
    d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for tok, _ in CREATED:
        try:
            requests.post(f"{API}/auth/delete-account", json={"apple_authorization_code": None}, headers=h(tok), timeout=20)
        except Exception:
            pass


class TestPromo:
    def test_requires_auth(self):
        r = requests.post(f"{API}/promo/redeem", json={"code": "STILLWATER30"}, timeout=20)
        assert r.status_code == 401

    def test_invalid_code_404(self):
        tok, _ = register()
        r = requests.post(f"{API}/promo/redeem", json={"code": "NOPE1234"}, headers=h(tok), timeout=20)
        assert r.status_code == 404
        assert "valid" in r.json()["detail"]

    def test_too_short_422(self):
        tok, _ = register()
        r = requests.post(f"{API}/promo/redeem", json={"code": "ab"}, headers=h(tok), timeout=20)
        assert r.status_code == 422

    def test_redeem_case_spaces_then_duplicate_and_me(self):
        tok, user = register()
        assert user.get("promo_premium_until") in (None, "")
        r = requests.post(f"{API}/promo/redeem", json={"code": " still water30 "}, headers=h(tok), timeout=20)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["days"] == 30
        until = parse(d["premium_until"])
        exp = datetime.now(timezone.utc) + timedelta(days=30)
        assert abs((until - exp).total_seconds()) < 120
        # duplicate by same user
        r2 = requests.post(f"{API}/promo/redeem", json={"code": "STILLWATER30"}, headers=h(tok), timeout=20)
        assert r2.status_code == 409
        # /auth/me reflects promo
        me = requests.get(f"{API}/auth/me", headers=h(tok), timeout=20).json()
        assert me["promo_premium_until"] == d["premium_until"]

    def test_stacking_second_code_extends(self):
        tok, _ = register()
        a = requests.post(f"{API}/promo/redeem", json={"code": "stillwater30"}, headers=h(tok), timeout=20).json()
        b = requests.post(f"{API}/promo/redeem", json={"code": "friends90"}, headers=h(tok), timeout=20)
        assert b.status_code == 200, b.text
        assert b.json()["days"] == 90
        diff = parse(b.json()["premium_until"]) - parse(a["premium_until"])
        assert abs(diff.total_seconds() - 90 * 86400) < 120

    def test_promo_user_is_premium_in_generation(self):
        """Promo user asks with free_try=True; server should treat as premium -> script.free_try False, free tries untouched."""
        tok, _ = register()
        assert requests.post(f"{API}/promo/redeem", json={"code": "STILLWATER30"}, headers=h(tok), timeout=20).status_code == 200
        r = requests.post(f"{API}/meditations/generate", json={"mood": "calm", "duration_min": 1, "free_try": True},
                          headers=h(tok), timeout=120, stream=True)
        assert r.status_code == 200, r.text
        body = r.content.decode()
        assert '"free_try": false' in body or '"free_try":false' in body, body[-500:]
        u = requests.get(f"{API}/usage", headers=h(tok), timeout=20).json()
        assert u["free_tries_used"] == 0
        assert u["month_used"] == 1
