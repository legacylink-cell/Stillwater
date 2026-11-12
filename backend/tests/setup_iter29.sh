#!/bin/bash
# Setup premium TEST_ user (FAMILY2026) + copied script with cached narration for iteration 29 tests
URL=$(grep EXPO_PUBLIC_BACKEND_URL /app/frontend/.env | cut -d= -f2)
TS=$(date +%s)
EMAIL="test_lock29_${TS}@example.com"
RESP=$(curl -s -X POST "$URL/api/auth/register" -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"TestPass123!\",\"name\":\"TEST_Lock29\"}")
TOKEN=$(echo "$RESP" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d.get("token") or d.get("session_token"))')
UID_=$(echo "$RESP" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["user"]["user_id"])')
echo "EMAIL=$EMAIL TOKEN=$TOKEN UID=$UID_"
curl -s -X POST "$URL/api/promo/redeem" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"code":"FAMILY2026"}'; echo
mongosh --quiet test_database --eval "
const s=db.scripts.findOne({id:'6a3d17ec01504b9683c56d76421cc9b4'},{_id:0});
s.id='TEST_lock29_1'; s.user_id='$UID_'; s.title='TEST_Lock29 Breath'; s.favorite=false;
db.scripts.insertOne(s); print('inserted script');"
echo "$TOKEN" > /tmp/iter29_token
