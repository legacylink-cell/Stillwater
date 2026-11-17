#!/bin/bash
# Iteration 36 setup: TEST premium non-admin user (FAMILY2026) + copied kids parent script (no brief, 3 min)
URL=$(grep EXPO_PUBLIC_BACKEND_URL /app/frontend/.env | cut -d= -f2)
TS=$(date +%s)
EMAIL="test_iter36_${TS}@example.com"
RESP=$(curl -s -X POST "$URL/api/auth/register" -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"TestPass123!\",\"name\":\"TEST_Iter36\"}")
TOKEN=$(echo "$RESP" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d.get("token") or d.get("session_token"))')
UID_=$(echo "$RESP" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["user"]["user_id"])')
echo "EMAIL=$EMAIL TOKEN=$TOKEN UID=$UID_"
curl -s -X POST "$URL/api/promo/redeem" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"code":"FAMILY2026"}'; echo
mongosh --quiet test_database --eval "
const s=db.scripts.findOne({id:'c0f18e852ad4448b9cd9d7f64fd155a5'},{_id:0});
for (const k of Object.keys(s)) if (k.startsWith('audio_')) delete s[k];
s.id='TEST_kids36_parent'; s.user_id='$UID_'; s.title='TEST_Maya and the Sleepy Bunny'; s.favorite=true; s.duration_min=3;
delete s.series_id; delete s.chapter; delete s.brief;
db.scripts.insertOne(s); print('inserted kids parent');"
echo "$TOKEN" > /tmp/iter36_token
echo "$UID_" > /tmp/iter36_uid
