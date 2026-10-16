"""Delete account + legal pages + apple_linked flag (iteration 11)."""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/')


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def _email():
    return f"TEST_del_{uuid.uuid4().hex[:10]}@stillwater.test"


def _register(client, email=None, name="DelTester", password="Stillwater123"):
    email = email or _email()
    r = client.post(f"{BASE_URL}/api/auth/register",
                    json={"name": name, "email": email, "password": password})
    assert r.status_code == 201, r.text
    data = r.json()
    return email, password, data["session_token"], data["user"]


# --- apple_linked flag on /auth/me and /auth/login ---
def test_apple_linked_false_on_email_register_me_login(client):
    email, password, tok, user = _register(client)
    assert user.get("apple_linked") is False, user

    me = client.get(f"{BASE_URL}/api/auth/me",
                    headers={"Authorization": f"Bearer {tok}"})
    assert me.status_code == 200
    assert me.json().get("apple_linked") is False

    r = client.post(f"{BASE_URL}/api/auth/login",
                    json={"email": email, "password": password})
    assert r.status_code == 200
    assert r.json()["user"].get("apple_linked") is False


# --- unauth delete must 401 ---
def test_delete_account_without_auth_401(client):
    r = client.post(f"{BASE_URL}/api/auth/delete-account", json={})
    assert r.status_code == 401


def test_delete_account_bad_token_401(client):
    r = client.post(f"{BASE_URL}/api/auth/delete-account",
                    json={}, headers={"Authorization": "Bearer not_a_real_token_xxx"})
    assert r.status_code == 401


# --- happy path: full account cleanup ---
def test_delete_account_full_cleanup(client):
    email, password, tok, user = _register(client)
    uid = user["user_id"]
    h = {"Authorization": f"Bearer {tok}"}

    # Create some data owned by this user: a meditation session
    sess = client.post(f"{BASE_URL}/api/sessions", headers=h,
                       json={"kind": "breathing", "title": "box", "duration_sec": 60})
    assert sess.status_code == 200, sess.text

    # Verify data exists pre-delete
    me1 = client.get(f"{BASE_URL}/api/auth/me", headers=h)
    assert me1.status_code == 200
    sess_list = client.get(f"{BASE_URL}/api/sessions", headers=h)
    assert sess_list.status_code == 200
    assert len(sess_list.json()) >= 1

    # DELETE
    r = client.post(f"{BASE_URL}/api/auth/delete-account", headers=h, json={})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body.get("ok") is True
    assert body.get("apple_revoked") is False  # not apple-linked

    # Old token now rejected
    me2 = client.get(f"{BASE_URL}/api/auth/me", headers=h)
    assert me2.status_code == 401

    # Login with same email+password rejected
    lg = client.post(f"{BASE_URL}/api/auth/login",
                     json={"email": email, "password": password})
    assert lg.status_code == 401

    # Can re-register the same email (user truly gone)
    rr = client.post(f"{BASE_URL}/api/auth/register",
                     json={"name": "RebornUser", "email": email, "password": password})
    assert rr.status_code == 201, rr.text
    # new user_id, no leftover sessions
    new_tok = rr.json()["session_token"]
    assert rr.json()["user"]["user_id"] != uid
    sess_after = client.get(f"{BASE_URL}/api/sessions",
                            headers={"Authorization": f"Bearer {new_tok}"})
    assert sess_after.status_code == 200
    assert sess_after.json() == []  # no residual sessions from the deleted account


# --- delete body with apple_authorization_code:null still works ---
def test_delete_account_body_null_code(client):
    _, _, tok, _ = _register(client)
    r = client.post(f"{BASE_URL}/api/auth/delete-account",
                    headers={"Authorization": f"Bearer {tok}"},
                    json={"apple_authorization_code": None})
    assert r.status_code == 200
    assert r.json() == {"ok": True, "apple_revoked": False}


# --- deleting user A must not touch user B ---
def test_delete_user_a_does_not_affect_user_b(client):
    _, _, tok_a, _ = _register(client)
    email_b, _, tok_b, _ = _register(client)
    hb = {"Authorization": f"Bearer {tok_b}"}

    # user B creates a session
    sb = client.post(f"{BASE_URL}/api/sessions", headers=hb,
                     json={"kind": "meditation", "title": "calm b", "duration_sec": 120})
    assert sb.status_code == 200
    sb_id = sb.json()["id"]

    # delete A
    rd = client.post(f"{BASE_URL}/api/auth/delete-account",
                     headers={"Authorization": f"Bearer {tok_a}"}, json={})
    assert rd.status_code == 200

    # user B still works, data intact
    me_b = client.get(f"{BASE_URL}/api/auth/me", headers=hb)
    assert me_b.status_code == 200
    assert me_b.json()["email"] == email_b.lower()
    list_b = client.get(f"{BASE_URL}/api/sessions", headers=hb)
    assert list_b.status_code == 200
    assert any(x["id"] == sb_id for x in list_b.json())

    # clean up B
    client.post(f"{BASE_URL}/api/auth/delete-account", headers=hb, json={})


# --- legal pages ---
def test_legal_privacy_html(client):
    r = client.get(f"{BASE_URL}/api/legal/privacy")
    assert r.status_code == 200
    assert "text/html" in r.headers.get("content-type", "")
    body = r.text
    assert "Privacy Policy" in body
    # must reference the in-app delete-account path
    assert "Delete account" in body
    assert "Profile" in body


def test_legal_terms_html(client):
    r = client.get(f"{BASE_URL}/api/legal/terms")
    assert r.status_code == 200
    assert "text/html" in r.headers.get("content-type", "")
    assert "Terms of Use" in r.text


def test_legal_unknown_page_404_or_422(client):
    r = client.get(f"{BASE_URL}/api/legal/bogus")
    # FastAPI Literal path param -> 422
    assert r.status_code in (404, 422)
