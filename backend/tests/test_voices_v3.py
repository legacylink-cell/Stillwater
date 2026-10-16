"""Backend coverage for iteration 9: voice samples + per-voice recordings."""
import os
import time

import pytest
import requests

def _load_backend_url():
    for key in ("EXPO_PUBLIC_BACKEND_URL", "EXPO_BACKEND_URL"):
        v = os.environ.get(key)
        if v:
            return v.rstrip("/")
    # Fall back to frontend/.env (pytest shell doesn't inherit expo env)
    try:
        with open("/app/frontend/.env") as fh:
            for line in fh:
                if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                    return line.split("=", 1)[1].strip().strip('"').rstrip("/")
    except OSError:
        pass
    raise RuntimeError("EXPO_PUBLIC_BACKEND_URL not set")


BASE_URL = _load_backend_url()
TOKEN = "test_session_token_123"
AUTH = {"Authorization": f"Bearer {TOKEN}"}

VOICES = ["shimmer", "sage", "coral", "ash", "onyx"]


# ------------- voice samples -------------
class TestVoiceSamples:
    def test_01_each_voice_sample_returns_mp3(self):
        for v in VOICES:
            r = requests.get(f"{BASE_URL}/api/voices/{v}/sample.mp3", timeout=120)
            assert r.status_code == 200, f"{v}: {r.status_code} {r.text[:200]}"
            assert r.headers.get("content-type", "").startswith("audio/mpeg"), r.headers
            assert len(r.content) > 2000, f"{v} content too small: {len(r.content)}"
            # MP3 header: ID3 or MPEG frame sync
            head = r.content[:4]
            assert head[:3] == b"ID3" or (head[0] == 0xFF and (head[1] & 0xE0) == 0xE0), f"not mp3: {head!r}"

    def test_02_sample_is_cached_fast(self):
        # second call to one voice should be fast (<2s) since cached from above
        t0 = time.time()
        r = requests.get(f"{BASE_URL}/api/voices/shimmer/sample.mp3", timeout=30)
        dt = time.time() - t0
        assert r.status_code == 200
        assert dt < 5.0, f"cached sample too slow: {dt:.2f}s"

    def test_03_invalid_voice_rejected(self):
        r = requests.get(f"{BASE_URL}/api/voices/bogus/sample.mp3", timeout=10)
        assert r.status_code == 422, (r.status_code, r.text[:200])


# ------------- per-voice narration -------------
# Reuse the seeded script id from main agent (6a3d17ec01504b9683c56d76421cc9b4)
SEEDED_SCRIPT_ID = "6a3d17ec01504b9683c56d76421cc9b4"


class TestPerVoiceAudio:
    def test_01_default_voice_audio_url(self):
        r = requests.post(
            f"{BASE_URL}/api/meditations/{SEEDED_SCRIPT_ID}/audio",
            headers=AUTH, timeout=180,
        )
        assert r.status_code == 200, r.text[:300]
        url = r.json()["url"]
        # default is shimmer; URL now includes ?voice=shimmer
        assert "voice=shimmer" in url, url
        # GET it
        r2 = requests.get(f"{BASE_URL}{url}", timeout=30)
        assert r2.status_code == 200
        assert r2.headers.get("content-type", "").startswith("audio/mpeg")

    def test_02_sage_voice_audio(self):
        r = requests.post(
            f"{BASE_URL}/api/meditations/{SEEDED_SCRIPT_ID}/audio?voice=sage",
            headers=AUTH, timeout=240,
        )
        assert r.status_code == 200, r.text[:300]
        url = r.json()["url"]
        assert "voice=sage" in url, url
        r2 = requests.get(f"{BASE_URL}/api/audio/{SEEDED_SCRIPT_ID}.mp3?voice=sage", timeout=30)
        assert r2.status_code == 200
        assert r2.headers.get("content-type", "").startswith("audio/mpeg")
        assert len(r2.content) > 5000

    def test_03_invalid_voice_param(self):
        r = requests.post(
            f"{BASE_URL}/api/meditations/{SEEDED_SCRIPT_ID}/audio?voice=bogus",
            headers=AUTH, timeout=10,
        )
        assert r.status_code == 422

    def test_04_second_sage_call_cached_fast(self):
        t0 = time.time()
        r = requests.post(
            f"{BASE_URL}/api/meditations/{SEEDED_SCRIPT_ID}/audio?voice=sage",
            headers=AUTH, timeout=30,
        )
        dt = time.time() - t0
        assert r.status_code == 200
        assert dt < 6.0, f"sage second call too slow: {dt:.2f}s"


if __name__ == "__main__":
    pytest.main([__file__, "-v", "-s"])
