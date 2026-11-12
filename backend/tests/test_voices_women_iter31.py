# Iteration 31: five women voices (samples + narration with coral) and multi-role About me
import os
import subprocess
import time
import uuid

import pytest
import requests


def _base():
    url = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or os.environ.get("EXPO_BACKEND_URL")
    if not url:
        with open("/app/frontend/.env") as f:
            for line in f:
                if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                    url = line.split("=", 1)[1].strip()
    return url.rstrip("/")


BASE_URL = _base()
SRC_SCRIPT = "6a3d17ec01504b9683c56d76421cc9b4"
WOMEN = ["coral", "shimmer", "sage", "nova", "alloy"]


def mongo(js: str) -> str:
    return subprocess.run(["mongosh", "--quiet", "test_database", "--eval", js], capture_output=True, text=True).stdout


@pytest.fixture(scope="module")
def user():
    """TEST_ user with FAMILY2026 premium + a copied script; deleted afterwards."""
    email = f"test_voice31_{int(time.time())}@example.com"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"email": email, "password": "TestPass123!", "name": "TEST_Voice31"})
    assert r.status_code in (200, 201), r.text
    d = r.json()
    token = d.get("token") or d.get("session_token")
    uid = d["user"]["user_id"]
    h = {"Authorization": f"Bearer {token}"}
    pr = requests.post(f"{BASE_URL}/api/promo/redeem", headers=h, json={"code": "FAMILY2026"})
    assert pr.status_code == 200, pr.text
    sid = f"TEST_voice31_{uuid.uuid4().hex[:8]}"
    out = mongo(f"""const s=db.scripts.findOne({{id:'{SRC_SCRIPT}'}},{{_id:0}});
      for (const k of Object.keys(s)) if (k.startsWith('audio_')) delete s[k];
      s.id='{sid}'; s.user_id='{uid}'; s.title='TEST_Voice31 Breath'; s.favorite=false;
      db.scripts.insertOne(s); print('ok');""")
    assert "ok" in out, out
    yield {"h": h, "uid": uid, "sid": sid, "email": email}
    # cleanup: delete script by id, then the account (erases sessions/scripts/audio)
    mongo(f"db.scripts.deleteOne({{id:'{sid}'}})")
    requests.post(f"{BASE_URL}/api/auth/delete-account", headers=h, json={"apple_authorization_code": None})


# Voice samples: 5 women 200 audio/mpeg, men removed (422)
@pytest.mark.parametrize("voice", WOMEN)
def test_sample_women(voice):
    r = requests.get(f"{BASE_URL}/api/voices/{voice}/sample.mp3", timeout=180)
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("audio/mpeg")
    assert len(r.content) > 20000, len(r.content)


@pytest.mark.parametrize("voice", ["ash", "onyx", "echo"])
def test_sample_men_rejected(voice):
    r = requests.get(f"{BASE_URL}/api/voices/{voice}/sample.mp3", timeout=30)
    assert r.status_code == 422


# Narration with coral (paragraph takes + silences)
def test_narration_coral(user):
    t0 = time.time()
    r = requests.post(f"{BASE_URL}/api/meditations/{user['sid']}/audio?voice=coral", headers=user["h"], timeout=240)
    assert r.status_code == 200, r.text
    assert r.json()["url"] == f"/api/audio/{user['sid']}.mp3?voice=coral"
    print(f"coral narration took {time.time()-t0:.1f}s")
    a = requests.get(f"{BASE_URL}{r.json()['url']}", timeout=60)
    assert a.status_code == 200
    assert a.headers["content-type"].startswith("audio/mpeg")
    secs = len(a.content) * 8 / 64000  # 64 kbps mono
    print(f"coral mp3 bytes={len(a.content)} ~{secs:.0f}s")
    assert secs > 60  # 877 chars of text + 6 paragraph silences
    # cached: second call fast and same url
    t1 = time.time()
    r2 = requests.post(f"{BASE_URL}/api/meditations/{user['sid']}/audio?voice=coral", headers=user["h"], timeout=60)
    assert r2.status_code == 200 and time.time() - t1 < 10
    doc = mongo(f"const d=db.scripts.findOne({{id:'{user['sid']}'}}); print(d.audio_coral_version, !!d.audio_coral_id)")
    assert "3 true" in doc, doc


def test_narration_men_rejected(user):
    for v in ("ash", "onyx"):
        r = requests.post(f"{BASE_URL}/api/meditations/{user['sid']}/audio?voice={v}", headers=user["h"], timeout=30)
        assert r.status_code == 422
        g = requests.get(f"{BASE_URL}/api/audio/{user['sid']}.mp3?voice={v}", timeout=30)
        assert g.status_code == 422


def test_audio_missing_voice_404(user):
    r = requests.get(f"{BASE_URL}/api/audio/{user['sid']}.mp3?voice=nova", timeout=30)
    assert r.status_code == 404


# About me: multi role, up to 200 chars
def test_about_multi_role_roundtrip(user):
    body = {"reasons": ["sleep"], "role": "Parent, Student, Night shift nurse", "weighs": None, "whole": None, "style": "gentle", "kids": []}
    r = requests.put(f"{BASE_URL}/api/me/about", headers=user["h"], json=body)
    assert r.status_code == 200, r.text
    g = requests.get(f"{BASE_URL}/api/me/about", headers=user["h"]).json()
    assert g["role"] == "Parent, Student, Night shift nurse"
    assert g["reasons"] == ["sleep"]


def test_about_role_200_ok_201_rejected(user):
    ok = requests.put(f"{BASE_URL}/api/me/about", headers=user["h"], json={"role": "a" * 200})
    assert ok.status_code == 200
    assert requests.get(f"{BASE_URL}/api/me/about", headers=user["h"]).json()["role"] == "a" * 200
    bad = requests.put(f"{BASE_URL}/api/me/about", headers=user["h"], json={"role": "a" * 201})
    assert bad.status_code == 422
