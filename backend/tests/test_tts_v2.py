"""TTS v2 (soft shimmer whisper + stitched silences) tests for Stillwater.

Covers:
- unit: split_phrases() behaviour
- API: POST /api/meditations/{id}/audio for a NEW adult script + a NEW kids script
       returns a url; GET /api/audio/{id}.mp3 returns a valid MP3 whose encoded
       duration is noticeably longer than raw text reading because of inserted silences
- scripts doc has audio_version==2 after a successful record
- second POST on an already-recorded script returns fast (cached)
- old script without audio_version is re-recorded (audio_version set to 2) and the
  previous GridFS file is deleted
"""
import os
import sys
import time
import uuid
import json

import pytest
import requests
from bson import ObjectId
from pymongo import MongoClient

# --- backend module import for unit tests ---------------------------------
sys.path.insert(0, "/app/backend")
from server import split_phrases, TTS_VERSION, PAUSE_PHRASE, PAUSE_PARAGRAPH, LEAD_IN  # noqa: E402

# --- Base URL & auth ------------------------------------------------------
for line in open("/app/frontend/.env"):
    if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
        BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
        break

TOKEN = "test_session_token_123"
AUTH = {"Authorization": f"Bearer {TOKEN}"}

# --- Mongo (for seeding old scripts + inspecting audio_version) -----------
MONGO_URL = "mongodb://localhost:27017"
DB_NAME = "test_database"
_mongo = MongoClient(MONGO_URL)
_db = _mongo[DB_NAME]

USER_ID = "user_test0001"

# shared state across tests
STATE: dict = {}


def _mp3_duration_sec(body: bytes) -> float:
    """Approximate duration of a CBR 64 kbps MP3 by file size (ignores ID3)."""
    off = 0
    if body[:3] == b"ID3":
        # skip ID3v2 header: size is 4 synch-safe bytes at offset 6..9
        size = (body[6] << 21) | (body[7] << 14) | (body[8] << 7) | body[9]
        off = 10 + size
    return (len(body) - off) / 8000.0  # 64 kbps = 8000 bytes/sec


# ===========================================================================
# unit: split_phrases
# ===========================================================================
class TestSplitPhrases:
    def test_splits_on_triple_dots(self):
        # Use phrases >= 30 chars so merge logic leaves them separate.
        out = split_phrases(
            "Breathe in slowly through your nose... "
            "hold the breath softly at the very top... "
            "now release it gently and completely."
        )
        assert len(out) == 3
        assert all(p.endswith(('.', '!', '?')) for p, _ in out)
        assert out[0][1] == PAUSE_PHRASE
        assert out[1][1] == PAUSE_PHRASE
        assert out[-1][1] == PAUSE_PARAGRAPH

    def test_splits_on_unicode_ellipsis(self):
        out = split_phrases(
            "Soft breath drifting in through the nose… "
            "deep stillness filling your whole body… "
            "a quiet mind resting here now."
        )
        assert len(out) == 3
        assert out[0][0].startswith("Soft breath")

    def test_merges_short_fragments(self):
        # "In...out" would produce two very short pieces; must merge into one phrase
        out = split_phrases("In... out.")
        assert len(out) == 1
        phrase = out[0][0]
        assert "in" in phrase.lower() and "out" in phrase.lower()
        assert phrase.endswith('.')

    def test_paragraph_breaks_use_paragraph_pause(self):
        text = "First paragraph line one. First paragraph line two.\n\nSecond paragraph here."
        out = split_phrases(text)
        # last phrase of each paragraph has PAUSE_PARAGRAPH, others PAUSE_PHRASE
        pauses = [pause for _, pause in out]
        assert PAUSE_PARAGRAPH in pauses
        # last entry is end-of-last-paragraph => PAUSE_PARAGRAPH
        assert out[-1][1] == PAUSE_PARAGRAPH

    def test_always_ends_with_punctuation(self):
        out = split_phrases("no final punctuation here")
        assert out[-1][0].endswith('.')

    def test_strips_empty_fragments(self):
        out = split_phrases("hello... ... world...")
        texts = [p for p, _ in out]
        # No empty / punctuation-only phrases
        assert all(any(c.isalnum() for c in p) for p in texts)
        assert len(texts) >= 1


# ===========================================================================
# API: new adult script → audio
# ===========================================================================
def _generate_script_via_sse(mood: str, duration_min: int, audience: str) -> dict:
    payload = {"mood": mood, "duration_min": duration_min, "audience": audience}
    with requests.post(
        f"{BASE_URL}/api/meditations/generate",
        json=payload,
        headers={"Content-Type": "application/json", **AUTH},
        stream=True, timeout=120,
    ) as r:
        assert r.status_code == 200, r.text[:200]
        for raw in r.iter_lines(decode_unicode=True):
            if not raw or not raw.startswith("data: "):
                continue
            msg = json.loads(raw[6:])
            if msg["type"] == "done":
                return msg["script"]
            if msg["type"] == "error":
                pytest.fail(f"generate error: {msg.get('message')}")
    pytest.fail("SSE ended without 'done'")


class TestNewAdultScriptAudio:
    """POST audio on a freshly-created adult script, then verify MP3 + duration."""

    def test_01_generate_then_record(self):
        script = _generate_script_via_sse("calm", 1, "adult")
        STATE["adult_script_id"] = script["id"]
        STATE["adult_content_len"] = len(f"{script['title']} {script['content']}")

        start = time.time()
        r = requests.post(
            f"{BASE_URL}/api/meditations/{script['id']}/audio",
            headers=AUTH, timeout=240,
        )
        STATE["adult_first_elapsed"] = time.time() - start
        assert r.status_code == 200, r.text[:400]
        body = r.json()
        assert body["url"] == f"/api/audio/{script['id']}.mp3"

    def test_02_audio_version_is_2(self):
        doc = _db.scripts.find_one({"id": STATE["adult_script_id"]})
        assert doc is not None
        assert doc.get("audio_version") == TTS_VERSION == 2
        assert doc.get("audio_file_id")
        STATE["adult_file_id_1"] = doc["audio_file_id"]

    def test_03_get_audio_is_valid_mp3(self):
        r = requests.get(
            f"{BASE_URL}/api/audio/{STATE['adult_script_id']}.mp3", timeout=60
        )
        assert r.status_code == 200
        assert "audio/mpeg" in r.headers.get("content-type", "")
        body = r.content
        assert len(body) > 20_000, f"mp3 too small: {len(body)}"
        # MPEG frame sync 0xFFFx or ID3 tag at head
        assert body[:3] == b"ID3" or (body[0] == 0xFF and (body[1] & 0xE0) == 0xE0)
        STATE["adult_mp3_bytes"] = body

    def test_04_duration_longer_than_raw_reading(self):
        """With inserted silences (1s lead-in + 1.8s between phrases + 3.2s between
        paragraphs) the MP3 must be noticeably longer than a 'reading at ~3 wps' rate."""
        body = STATE["adult_mp3_bytes"]
        duration = _mp3_duration_sec(body)
        STATE["adult_duration"] = duration

        doc = _db.scripts.find_one({"id": STATE["adult_script_id"]})
        words = len(f"{doc['title']} {doc['content']}".split())
        raw_reading_sec = words / 3.0  # ~3 words/sec normal reading

        # inserted silences alone, from server.py split_phrases:
        phrases = split_phrases(f"{doc['title']}.\n\n{doc['content']}")
        silence_total = LEAD_IN + sum(pause for _, pause in phrases)

        # Should be at least raw_reading + a large fraction of silences
        assert duration >= raw_reading_sec + 0.5 * silence_total, (
            f"duration={duration:.1f}s raw={raw_reading_sec:.1f}s silences={silence_total:.1f}s"
        )
        # Sanity floor: at least 20 seconds for a 1-minute meditation
        assert duration > 20, f"duration too short: {duration:.1f}s"

    def test_05_second_post_is_cached_and_fast(self):
        start = time.time()
        r = requests.post(
            f"{BASE_URL}/api/meditations/{STATE['adult_script_id']}/audio",
            headers=AUTH, timeout=30,
        )
        elapsed = time.time() - start
        assert r.status_code == 200
        assert elapsed < 5, f"cached call too slow: {elapsed:.1f}s"
        # file id unchanged
        doc = _db.scripts.find_one({"id": STATE["adult_script_id"]})
        assert doc["audio_file_id"] == STATE["adult_file_id_1"]


# ===========================================================================
# API: new kids script → audio
# ===========================================================================
class TestNewKidsScriptAudio:
    def test_01_generate_kids_then_record(self):
        script = _generate_script_via_sse("sleepy", 1, "kids")
        STATE["kids_script_id"] = script["id"]
        assert script["audience"] == "kids"

        r = requests.post(
            f"{BASE_URL}/api/meditations/{script['id']}/audio",
            headers=AUTH, timeout=240,
        )
        assert r.status_code == 200, r.text[:400]
        assert r.json()["url"] == f"/api/audio/{script['id']}.mp3"

    def test_02_audio_version_is_2_kids(self):
        doc = _db.scripts.find_one({"id": STATE["kids_script_id"]})
        assert doc.get("audio_version") == 2
        assert doc.get("audience") == "kids"

    def test_03_kids_mp3_valid_and_long(self):
        r = requests.get(
            f"{BASE_URL}/api/audio/{STATE['kids_script_id']}.mp3", timeout=60
        )
        assert r.status_code == 200
        body = r.content
        assert body[:3] == b"ID3" or (body[0] == 0xFF and (body[1] & 0xE0) == 0xE0)
        assert len(body) > 20_000
        assert _mp3_duration_sec(body) > 20


# ===========================================================================
# API: old script without audio_version gets re-recorded + prior file deleted
# ===========================================================================
class TestLegacyScriptReRecord:
    """Seed a script that already has an audio_file_id but no audio_version, then
    POST audio and verify: audio_version becomes 2, audio_file_id changes, and the
    old GridFS file is deleted."""

    def test_01_seed_legacy_doc_with_existing_gridfs_file(self):
        # Re-use the first adult audio bytes as a 'legacy' GridFS blob.
        legacy_bytes = STATE.get("adult_mp3_bytes")
        assert legacy_bytes, "requires adult-script tests to run first"

        # upload a fresh file to GridFS directly
        from gridfs import GridFS
        fs = GridFS(_db, collection="audio")
        old_file_id = fs.put(legacy_bytes, filename="legacy.mp3")
        STATE["legacy_old_file_id"] = str(old_file_id)

        legacy_id = uuid.uuid4().hex
        STATE["legacy_script_id"] = legacy_id
        _db.scripts.insert_one({
            "id": legacy_id,
            "user_id": USER_ID,
            "mood": "legacy",
            "duration_min": 1,
            "title": "Legacy breath",
            "content": "Breathe in slowly... breathe out gently. Rest here now.",
            "audience": "adult",
            "favorite": False,
            "created_at": "2025-01-01T00:00:00+00:00",
            "audio_file_id": str(old_file_id),
            # NB: no audio_version field => should be treated as stale
        })

    def test_02_post_audio_triggers_rerecord(self):
        start = time.time()
        r = requests.post(
            f"{BASE_URL}/api/meditations/{STATE['legacy_script_id']}/audio",
            headers=AUTH, timeout=240,
        )
        elapsed = time.time() - start
        STATE["legacy_elapsed"] = elapsed
        assert r.status_code == 200, r.text[:400]
        # test_03/04/05 verify that re-record actually happened (audio_file_id
        # changed + old GridFS file deleted + audio_version set to 2).

    def test_03_audio_version_now_2_and_file_changed(self):
        doc = _db.scripts.find_one({"id": STATE["legacy_script_id"]})
        assert doc.get("audio_version") == 2
        assert doc.get("audio_file_id") != STATE["legacy_old_file_id"], (
            "audio_file_id should have been replaced with a freshly-recorded file"
        )
        STATE["legacy_new_file_id"] = doc["audio_file_id"]

    def test_04_old_gridfs_file_is_deleted(self):
        # The old file id should no longer exist in the audio GridFS bucket
        exists = _db["audio.files"].find_one({"_id": ObjectId(STATE["legacy_old_file_id"])})
        assert exists is None, "old GridFS file was not deleted after re-record"
        # The new file should exist
        new_exists = _db["audio.files"].find_one({"_id": ObjectId(STATE["legacy_new_file_id"])})
        assert new_exists is not None

    def test_05_new_mp3_served(self):
        r = requests.get(
            f"{BASE_URL}/api/audio/{STATE['legacy_script_id']}.mp3", timeout=60
        )
        assert r.status_code == 200
        body = r.content
        assert body[:3] == b"ID3" or (body[0] == 0xFF and (body[1] & 0xE0) == 0xE0)


# ===========================================================================
# Cleanup: remove our seeded data
# ===========================================================================
def teardown_module(_mod):
    from gridfs import GridFS
    fs = GridFS(_db, collection="audio")
    for key in ("adult_script_id", "kids_script_id", "legacy_script_id"):
        sid = STATE.get(key)
        if not sid:
            continue
        doc = _db.scripts.find_one({"id": sid})
        if doc and doc.get("audio_file_id"):
            try:
                fs.delete(ObjectId(doc["audio_file_id"]))
            except Exception:
                pass
        _db.scripts.delete_one({"id": sid})
