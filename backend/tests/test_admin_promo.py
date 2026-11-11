# Admin promo dashboard tests: auth gating (401/403), list, create, pause, revoke, is_admin flag
# Requires backend/.env ADMIN_EMAILS to include test_admin@example.com during the run.
import os
import uuid

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
FREE_TOKEN = "test_session_token_123"
ADMIN_EMAIL = "TEST_admin@example.com"
CREATED_USERS = []  # tokens
CREATED_CODES = []
SEEDED = ["STILLWATER30", "FRIENDS90", "VIPYEAR", "FAMILY2026"]


def h(tok):
    return {"Authorization": f"Bearer {tok}"}


def register(email=None, name="TEST User"):
    email = email or f"TEST_adm_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{API}/auth/register", json={"name": name, "email": email, "password": "Stillwater123"}, timeout=20)
    if r.status_code == 409:
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": "Stillwater123"}, timeout=20)
        assert r.status_code == 200, r.text
    else:
        assert r.status_code == 201, r.text
    d = r.json()
    CREATED_USERS.append(d["session_token"])
    return d["session_token"], d["user"]


@pytest.fixture(scope="module")
def admin():
    tok, user = register(ADMIN_EMAIL, "TEST Admin")
    if not user.get("is_admin"):
        pytest.skip("ADMIN_EMAILS not configured for TEST admin")
    return tok


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for tok in CREATED_USERS:
        try:
            requests.post(f"{API}/auth/delete-account", json={"apple_authorization_code": None}, headers=h(tok), timeout=20)
        except Exception:
            pass


def find(codes, code):
    return next((c for c in codes if c["code"] == code), None)


class TestAdminGating:
    def test_no_auth_401(self):
        assert requests.get(f"{API}/admin/promo", timeout=20).status_code == 401
        assert requests.post(f"{API}/admin/promo", json={"code": "XXXX", "days": 7, "max_uses": 1}, timeout=20).status_code == 401
        assert requests.post(f"{API}/admin/promo/revoke", json={"user_id": "x"}, timeout=20).status_code == 401

    def test_non_admin_403(self):
        assert requests.get(f"{API}/admin/promo", headers=h(FREE_TOKEN), timeout=20).status_code == 403
        assert requests.post(f"{API}/admin/promo", json={"code": "TEST_X1", "days": 7, "max_uses": 1}, headers=h(FREE_TOKEN), timeout=20).status_code == 403
        assert requests.patch(f"{API}/admin/promo/STILLWATER30", json={"active": False}, headers=h(FREE_TOKEN), timeout=20).status_code == 403
        assert requests.post(f"{API}/admin/promo/revoke", json={"user_id": "user_test0001"}, headers=h(FREE_TOKEN), timeout=20).status_code == 403

    def test_me_is_admin_flag(self, admin):
        me = requests.get(f"{API}/auth/me", headers=h(admin), timeout=20).json()
        assert me["is_admin"] is True
        me2 = requests.get(f"{API}/auth/me", headers=h(FREE_TOKEN), timeout=20).json()
        assert me2["is_admin"] is False


class TestAdminPromo:
    def test_list_has_seeded(self, admin):
        r = requests.get(f"{API}/admin/promo", headers=h(admin), timeout=20)
        assert r.status_code == 200
        codes = r.json()
        for s in SEEDED:
            c = find(codes, s)
            assert c is not None, s
            for k in ("uses", "max_uses", "active", "redemptions", "days"):
                assert k in c
            assert "_id" not in c
        fam = find(codes, "FAMILY2026")
        assert fam["days"] == 36500 and fam["max_uses"] == 10000

    def test_create_validation(self, admin):
        bad = [{"code": "ab", "days": 7, "max_uses": 1}, {"code": "TESTOK1", "days": 0, "max_uses": 1},
               {"code": "TESTOK1", "days": 7, "max_uses": 0}, {"code": "TESTOK1", "days": 40000, "max_uses": 1}, {"code": "TESTOK1"}]
        for b in bad:
            r = requests.post(f"{API}/admin/promo", json=b, headers=h(admin), timeout=20)
            assert r.status_code == 422, (b, r.status_code)

    def test_create_pause_redeem_revoke_flow(self, admin):
        raw = f"test {uuid.uuid4().hex[:6]}"
        code = raw.replace(" ", "").upper()
        r = requests.post(f"{API}/admin/promo", json={"code": raw, "days": 7, "max_uses": 2}, headers=h(admin), timeout=20)
        assert r.status_code == 201, r.text
        CREATED_CODES.append(code)
        d = r.json()
        assert d["code"] == code and d["uses"] == 0 and d["active"] is True and d["days"] == 7 and "_id" not in d
        # duplicate (case-insensitive)
        r = requests.post(f"{API}/admin/promo", json={"code": code.lower(), "days": 7, "max_uses": 2}, headers=h(admin), timeout=20)
        assert r.status_code == 409
        # appears in list
        c = find(requests.get(f"{API}/admin/promo", headers=h(admin), timeout=20).json(), code)
        assert c and c["redemptions"] == []

        # user redeems
        utok, user = register(name="TEST Redeemer")
        r = requests.post(f"{API}/promo/redeem", json={"code": code.lower()}, headers=h(utok), timeout=20)
        assert r.status_code == 200, r.text
        c = find(requests.get(f"{API}/admin/promo", headers=h(admin), timeout=20).json(), code)
        assert c["uses"] == 1 and len(c["redemptions"]) == 1
        red = c["redemptions"][0]
        assert red["user_id"] == user["user_id"] and red["name"] == "TEST Redeemer"
        assert red["email"] == user["email"] and red["active"] is True and red["revoked"] is False and red["redeemed_at"]

        # pause -> second user can't redeem (404)
        r = requests.patch(f"{API}/admin/promo/{code}", json={"active": False}, headers=h(admin), timeout=20)
        assert r.status_code == 200 and r.json()["active"] is False
        u2tok, _ = register(name="TEST Second")
        r = requests.post(f"{API}/promo/redeem", json={"code": code}, headers=h(u2tok), timeout=20)
        assert r.status_code == 404
        # unpause -> redeem works again
        r = requests.patch(f"{API}/admin/promo/{code.lower()}", json={"active": True}, headers=h(admin), timeout=20)
        assert r.status_code == 200 and r.json()["active"] is True

        # revoke first user
        r = requests.post(f"{API}/admin/promo/revoke", json={"user_id": user["user_id"]}, headers=h(admin), timeout=20)
        assert r.status_code == 200 and r.json()["ok"] is True
        me = requests.get(f"{API}/auth/me", headers=h(utok), timeout=20).json()
        assert not me.get("promo_premium_until")
        c = find(requests.get(f"{API}/admin/promo", headers=h(admin), timeout=20).json(), code)
        red = c["redemptions"][0]
        assert red["active"] is False and red["revoked"] is True

    def test_patch_errors(self, admin):
        assert requests.patch(f"{API}/admin/promo/NOPE_{uuid.uuid4().hex[:5]}", json={"active": False}, headers=h(admin), timeout=20).status_code == 404
        assert requests.patch(f"{API}/admin/promo/STILLWATER30", json={}, headers=h(admin), timeout=20).status_code == 400
        assert requests.patch(f"{API}/admin/promo/STILLWATER30", json={"days": 0}, headers=h(admin), timeout=20).status_code == 422

    def test_revoke_unknown_user_404(self, admin):
        r = requests.post(f"{API}/admin/promo/revoke", json={"user_id": "user_nope_xyz"}, headers=h(admin), timeout=20)
        assert r.status_code == 404

    def test_seeded_codes_still_redeemable(self, admin):
        tok, user = register(name="TEST Family")
        r = requests.post(f"{API}/promo/redeem", json={"code": "family2026"}, headers=h(tok), timeout=20)
        assert r.status_code == 200, r.text
        assert r.json()["days"] == 36500
        me = requests.get(f"{API}/auth/me", headers=h(tok), timeout=20).json()
        assert me.get("promo_premium_until", "").startswith(str(int(me["promo_premium_until"][:4])))
        assert int(me["promo_premium_until"][:4]) >= 2125
