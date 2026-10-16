"""Tests for the new password + Apple auth flow (iteration 10)."""
import os
import time
import uuid
import pytest
import requests

BASE_URL = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/')


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def _new_email():
    return f"TEST_v4_{uuid.uuid4().hex[:10]}@stillwater.test"


# --- register ---
def test_register_success_201(client):
    body = {"name": "V4 Tester", "email": _new_email(), "password": "Stillwater123"}
    r = client.post(f"{BASE_URL}/api/auth/register", json=body)
    assert r.status_code == 201, r.text
    data = r.json()
    assert "session_token" in data and len(data["session_token"]) > 20
    assert data["user"]["email"] == body["email"].lower()
    assert data["user"]["name"] == "V4 Tester"
    # verify /auth/me works
    me = client.get(f"{BASE_URL}/api/auth/me",
                    headers={"Authorization": f"Bearer {data['session_token']}"})
    assert me.status_code == 200
    assert me.json()["user_id"] == data["user"]["user_id"]


def test_register_duplicate_case_insensitive_409(client):
    email = _new_email()
    r1 = client.post(f"{BASE_URL}/api/auth/register",
                     json={"name": "A", "email": email, "password": "Stillwater123"})
    assert r1.status_code == 201
    r2 = client.post(f"{BASE_URL}/api/auth/register",
                     json={"name": "B", "email": email.upper(), "password": "Stillwater123"})
    assert r2.status_code == 409


def test_register_invalid_email_422(client):
    r = client.post(f"{BASE_URL}/api/auth/register",
                    json={"name": "x", "email": "not-an-email", "password": "Stillwater123"})
    assert r.status_code == 422


def test_register_short_password_422(client):
    r = client.post(f"{BASE_URL}/api/auth/register",
                    json={"name": "x", "email": _new_email(), "password": "short1"})
    assert r.status_code == 422


# --- login ---
def test_login_success_and_logout(client):
    email = _new_email()
    reg = client.post(f"{BASE_URL}/api/auth/register",
                      json={"name": "LoginTest", "email": email, "password": "Stillwater123"})
    assert reg.status_code == 201

    r = client.post(f"{BASE_URL}/api/auth/login",
                    json={"email": email.upper(), "password": "Stillwater123"})
    assert r.status_code == 200
    tok = r.json()["session_token"]

    me = client.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {tok}"})
    assert me.status_code == 200

    out = client.post(f"{BASE_URL}/api/auth/logout", headers={"Authorization": f"Bearer {tok}"})
    assert out.status_code == 200
    me2 = client.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {tok}"})
    assert me2.status_code == 401


def test_login_wrong_password_401(client):
    email = _new_email()
    client.post(f"{BASE_URL}/api/auth/register",
                json={"name": "x", "email": email, "password": "Stillwater123"})
    r = client.post(f"{BASE_URL}/api/auth/login",
                    json={"email": email, "password": "WrongPass999"})
    assert r.status_code == 401
    # generic error — must not leak which field was wrong
    detail = r.json().get("detail", "").lower()
    assert "incorrect" in detail or "invalid" in detail


def test_login_unknown_email_401(client):
    r = client.post(f"{BASE_URL}/api/auth/login",
                    json={"email": f"nobody_{uuid.uuid4().hex[:6]}@stillwater.test",
                          "password": "whatever12"})
    assert r.status_code == 401


# --- apple ---
def test_apple_garbage_token_401(client):
    r = client.post(f"{BASE_URL}/api/auth/apple",
                    json={"identity_token": "not.a.jwt", "full_name": "x", "email": None})
    assert r.status_code == 401


# --- removed endpoint ---
def test_removed_emergent_session_endpoint(client):
    r = client.post(f"{BASE_URL}/api/auth/session", json={})
    assert r.status_code in (404, 405), f"Expected 404/405, got {r.status_code}: {r.text[:200]}"


# --- seeded tokens still work ---
@pytest.mark.parametrize("token", ["test_session_token_123", "test_session_token_456"])
def test_seeded_tokens_still_valid(client, token):
    r = client.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200, f"Seeded token {token} failed: {r.text}"


# --- subscribed user_test0001 regression: sessions + stats ---
def test_subscribed_user_sessions_and_stats(client):
    h = {"Authorization": "Bearer test_session_token_123"}
    s = client.get(f"{BASE_URL}/api/sessions", headers=h)
    assert s.status_code == 200
    assert isinstance(s.json(), list)
    st = client.get(f"{BASE_URL}/api/stats?tz_offset_min=0", headers=h)
    assert st.status_code == 200
    for f in ("current_streak", "longest_streak", "total_minutes", "total_sessions", "today_done"):
        assert f in st.json()


# --- rate limiting (use a brand-new email to avoid tripping demo@) ---
def test_rate_limit_after_5_failures(client):
    email = f"TEST_ratelimit_{uuid.uuid4().hex[:6]}@stillwater.test"
    # user doesn't exist — every attempt is a failed login
    codes = []
    for _ in range(5):
        r = client.post(f"{BASE_URL}/api/auth/login",
                        json={"email": email, "password": "WrongPassword1"})
        codes.append(r.status_code)
    assert all(c == 401 for c in codes), codes
    r6 = client.post(f"{BASE_URL}/api/auth/login",
                     json={"email": email, "password": "WrongPassword1"})
    assert r6.status_code == 429, f"Expected 429 after 5 failures, got {r6.status_code}"
