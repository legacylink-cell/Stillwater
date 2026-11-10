# Helper (iteration 24): create a throwaway TEST_ user with one favourite adult meditation for Today-favourites UI check
import json
import os
import sys
import time

import requests

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") + "/api"

if len(sys.argv) > 1 and sys.argv[1] == "delete":
    tok = sys.argv[2]
    r = requests.post(f"{BASE}/auth/delete-account", json={"apple_authorization_code": None}, headers={"Authorization": f"Bearer {tok}"})
    print("delete", r.status_code, r.text[:200])
    sys.exit(0)

email = f"TEST_fav_{int(time.time())}@example.com"
r = requests.post(f"{BASE}/auth/register", json={"name": "TEST_Fav", "email": email, "password": "Stillwater123"})
print("register", r.status_code)
d = r.json()
tok = d.get("session_token") or d.get("token")
h = {"Authorization": f"Bearer {tok}"}
g = requests.post(f"{BASE}/meditations/generate", json={"mood": "calm", "duration_min": 3, "free_try": True}, headers=h, timeout=120)
print("generate", g.status_code, g.text[:150])
time.sleep(2)
lst = requests.get(f"{BASE}/meditations?audience=adult", headers=h).json()
sid = lst[0]["id"] if lst else None
f = requests.patch(f"{BASE}/meditations/{sid}/favorite", json={"favorite": True}, headers=h)
print("favorite", f.status_code)
print(json.dumps({"token": tok, "email": email, "script_id": sid}))
