# Iteration 35: Kids story series server rules (Chapter prefix, no brief copy) + voice guard 503 (run with ELEVEN_RESERVE_PCT=99.9)
import json
import os
import subprocess
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
USER_TOKEN = open("/tmp/iter35_token").read().strip()
PARENT_ID = "TEST_kids35_parent"
STATE = {}


def h(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


def mongo(js):
    return subprocess.run(["mongosh", "--quiet", "test_database", "--eval", js], capture_output=True, text=True).stdout.strip()


# ---- Story series: chapter from a parent without a brief ----
@pytest.mark.skipif(os.environ.get("GUARD_ONLY") == "1", reason="guard-only run")
class TestSeriesChapter:
    def test_chapter2(self):
        r = requests.post(f"{BASE_URL}/api/meditations/generate", headers=h(USER_TOKEN), stream=True, timeout=180,
                          json={"mood": "bedtime", "duration_min": 3, "audience": "kids", "continue_from": PARENT_ID})
        assert r.status_code == 200, r.text
        s = None
        for line in r.iter_lines(decode_unicode=True):
            if line and line.startswith("data: "):
                ev = json.loads(line[6:])
                if ev["type"] == "done":
                    s = ev["script"]
                assert ev["type"] != "error", ev
        assert s
        print("ch2", s["id"], s["title"])
        STATE["ch2"] = s
        open("/tmp/iter35_ch2", "w").write(s["id"])
        assert s["chapter"] == 2 and s["series_id"] == PARENT_ID
        assert s["title"].startswith("Chapter 2:")

    def test_chapter2_no_brief_stored(self):
        if "ch2" not in STATE:
            pytest.skip("no ch2")
        out = mongo(f"const d=db.scripts.findOne({{id:'{STATE['ch2']['id']}'}}); print(JSON.stringify({{has:('brief' in d), b:d.brief||null}}))")
        print(out)
        assert json.loads(out)["has"] is False

    def test_chapter2_get(self):
        if "ch2" not in STATE:
            pytest.skip("no ch2")
        d = requests.get(f"{BASE_URL}/api/meditations/{STATE['ch2']['id']}", headers=h(USER_TOKEN), timeout=30).json()
        assert d["series_id"] == PARENT_ID and d["chapter"] == 2 and d["title"].startswith("Chapter 2:")


# ---- Voice guard (only when backend runs with ELEVEN_RESERVE_PCT=99.9) ----
@pytest.mark.skipif(os.environ.get("GUARD_ONLY") != "1", reason="needs ELEVEN_RESERVE_PCT=99.9")
class TestVoiceGuard:
    def test_narration_503_friendly(self):
        n_before = mongo("print(db.audio_log.countDocuments({}))")
        r = requests.post(f"{BASE_URL}/api/meditations/{PARENT_ID}/audio", headers=h(USER_TOKEN), timeout=60)
        print(r.status_code, r.text)
        assert r.status_code == 503
        assert "resting" in r.json()["detail"]
        assert mongo("print(db.audio_log.countDocuments({}))") == n_before
