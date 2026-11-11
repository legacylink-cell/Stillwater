# Iteration 27: admin security fix (apple_sub AND listed email), code charset validation, short promo regression.
# Setup (manual): ADMIN_EMAILS="test_admin@example.com,test_pwadmin@example.com" in backend/.env and a Mongo user doc
# user_testadmin27 (email test_admin@example.com, apple_sub set) with session token test_admin_token_27.
import os
import uuid

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
ADMIN_TOKEN = "test_admin_token_27"
FREE_TOKEN = "test_session_token_123"
PW = "Stillwater123"
CREATED_TOKENS = []
CREATED_CODES = []


def h(t):
    return {"Authorization": f"Bearer {t}"}


def register(email):
    r = requests.post(f"{API}/auth/register", json={"name": "TEST User", "email": email, "password": PW}, timeout=20)
    assert r.status_code == 201, r.text
    d = r.json()
    CREATED_TOKENS.append(d["session_token"])
    return d["session_token"], d["user"]


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for tok in CREATED_TOKENS:
        requests.post(f"{API}/auth/delete-account", json={"apple_authorization_code": None}, headers=h(tok), timeout=20)


@pytest.fixture(scope="module")
def admin():
    r = requests.get(f"{API}/auth/me", headers=h(ADMIN_TOKEN), timeout=20)
    if r.status_code != 200 or not r.json().get("is_admin"):
        pytest.skip("Apple admin test user not seeded")
    return ADMIN_TOKEN


# --- Security: password account with listed email is NOT admin
class TestAdminSecurity:
    def test_password_account_with_admin_email_not_admin(self):
        tok, user = register("TEST_pwadmin@example.com")
        assert user["email"] == "test_pwadmin@example.com"
        assert user["is_admin"] is False
        me = requests.get(f"{API}/auth/me", headers=h(tok), timeout=20).json()
        assert me["is_admin"] is False and me["apple_linked"] is False
        assert requests.get(f"{API}/admin/promo", headers=h(tok), timeout=20).status_code == 403
        assert requests.post(f"{API}/admin/promo", json={"code": "TESTHACK", "days": 7, "max_uses": 1}, headers=h(tok), timeout=20).status_code == 403
        assert requests.patch(f"{API}/admin/promo/STILLWATER30", json={"active": False}, headers=h(tok), timeout=20).status_code == 403
        assert requests.post(f"{API}/admin/promo/revoke", json={"user_id": "x"}, headers=h(tok), timeout=20).status_code == 403

    def test_password_account_with_owner_email_not_admin(self):
        # owner relay email isn't in the DB; registering it with a password must not give admin
        r = requests.post(f"{API}/auth/register", json={"name": "TEST", "email": "6ZJ69hgnjs@privaterelay.appleid.com", "password": PW}, timeout=20)
        if r.status_code == 409:
            pytest.skip("owner email already in DB")
        assert r.status_code == 201, r.text
        CREATED_TOKENS.append(r.json()["session_token"])
        assert r.json()["user"]["is_admin"] is False
        assert requests.get(f"{API}/admin/promo", headers=h(r.json()["session_token"]), timeout=20).status_code == 403

    def test_login_does_not_grant_admin(self):
        r = requests.post(f"{API}/auth/login", json={"email": "test_pwadmin@example.com", "password": PW}, timeout=20)
        assert r.status_code == 200, r.text
        CREATED_TOKENS.append(r.json()["session_token"])
        assert r.json()["user"]["is_admin"] is False

    def test_apple_doc_with_listed_email_is_admin(self, admin):
        me = requests.get(f"{API}/auth/me", headers=h(admin), timeout=20).json()
        assert me["is_admin"] is True and me["apple_linked"] is True
        r = requests.get(f"{API}/admin/promo", headers=h(admin), timeout=20)
        assert r.status_code == 200
        assert {"STILLWATER30", "FRIENDS90", "VIPYEAR", "FAMILY2026"} <= {c["code"] for c in r.json()}

    def test_non_admin_free_user_403(self):
        assert requests.get(f"{API}/admin/promo", headers=h(FREE_TOKEN), timeout=20).status_code == 403


# --- Code charset validation
class TestCodeCharset:
    @pytest.mark.parametrize("bad", ["TEST/AB", "TEST?AB", "TEST#AB", "TEST.AB", "TEST%2F", "TÉST1", "TEST@1", "TEST\tAB"])
    def test_rejects_bad_chars(self, admin, bad):
        r = requests.post(f"{API}/admin/promo", json={"code": bad, "days": 7, "max_uses": 1}, headers=h(admin), timeout=20)
        assert r.status_code == 422, f"{bad!r} -> {r.status_code} {r.text}"

    def test_accepts_allowed_chars(self, admin):
        raw = f"test_a-b {uuid.uuid4().hex[:4]}"
        r = requests.post(f"{API}/admin/promo", json={"code": raw, "days": 7, "max_uses": 2}, headers=h(admin), timeout=20)
        assert r.status_code == 201, r.text
        code = r.json()["code"]
        CREATED_CODES.append(code)
        assert code == raw.replace(" ", "").upper()
        assert r.json()["uses"] == 0 and r.json()["active"] is True


# --- Short regression: create -> redeem -> pause -> list -> revoke
class TestRegression:
    def test_full_flow(self, admin):
        code = f"TESTR{uuid.uuid4().hex[:5].upper()}"
        assert requests.post(f"{API}/admin/promo", json={"code": code, "days": 30, "max_uses": 5}, headers=h(admin), timeout=20).status_code == 201
        CREATED_CODES.append(code)
        assert requests.post(f"{API}/admin/promo", json={"code": code.lower(), "days": 30, "max_uses": 5}, headers=h(admin), timeout=20).status_code == 409
        tok, user = register(f"TEST_red_{uuid.uuid4().hex[:6]}@example.com")
        r = requests.post(f"{API}/promo/redeem", json={"code": code.lower()}, headers=h(tok), timeout=20)
        assert r.status_code == 200 and r.json()["days"] == 30
        assert requests.post(f"{API}/promo/redeem", json={"code": code}, headers=h(tok), timeout=20).status_code == 409
        lst = {c["code"]: c for c in requests.get(f"{API}/admin/promo", headers=h(admin), timeout=20).json()}
        assert lst[code]["uses"] == 1
        red = lst[code]["redemptions"][0]
        assert red["user_id"] == user["user_id"] and red["active"] is True and red["email"] == user["email"]
        p = requests.patch(f"{API}/admin/promo/{code}", json={"active": False}, headers=h(admin), timeout=20)
        assert p.status_code == 200 and p.json()["active"] is False
        tok2, _ = register(f"TEST_red2_{uuid.uuid4().hex[:6]}@example.com")
        assert requests.post(f"{API}/promo/redeem", json={"code": code}, headers=h(tok2), timeout=20).status_code == 404
        assert requests.post(f"{API}/admin/promo/revoke", json={"user_id": user["user_id"]}, headers=h(admin), timeout=20).status_code == 200
        me = requests.get(f"{API}/auth/me", headers=h(tok), timeout=20).json()
        assert me["promo_premium_until"] is None
        lst = {c["code"]: c for c in requests.get(f"{API}/admin/promo", headers=h(admin), timeout=20).json()}
        assert lst[code]["redemptions"][0]["revoked"] is True and lst[code]["redemptions"][0]["active"] is False
