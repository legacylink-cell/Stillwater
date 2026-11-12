#!/bin/bash
# Setup premium TEST_ user (FAMILY2026) + copied script (no cached audio) for iteration 31 UI tests
URL=$(grep EXPO_PUBLIC_BACKEND_URL /app/frontend/.env | cut -d= -f2)
TS=$(date +%s)
EMAIL="test_voiceui31_${TS}@example.com"
RESP=$(curl -s -X POST "$URL/api/auth/register" -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"TestPass123!\",\"name\":\"TEST_VoiceUI\"}")
TOKEN=$(echo "$RESP" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d.get("token") or d.get("session_token"))')
UID_=$(echo "$RESP" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["user"]["user_id"])')
echo "EMAIL=$EMAIL TOKEN=$TOKEN UID=$UID_"
curl -s -X POST "$URL/api/promo/redeem" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"code":"FAMILY2026"}'; echo
mongosh --quiet test_database --eval "
const s=db.scripts.findOne({id:'6a3d17ec01504b9683c56d76421cc9b4'},{_id:0});
for (const k of Object.keys(s)) if (k.startsWith('audio_')) delete s[k];
s.id='TEST_voiceui31_1'; s.user_id='$UID_'; s.title='TEST_VoiceUI Breath'; s.favorite=false;
db.scripts.insertOne(s); print('inserted script');"
echo "$TOKEN" > /tmp/iter31_token
