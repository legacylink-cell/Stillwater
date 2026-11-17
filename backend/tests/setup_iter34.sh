#!/bin/bash
# Iteration 34 setup: TEST admin (apple_sub + ADMIN_EMAILS) + TEST premium non-admin user with a copied kids script
URL=$(grep EXPO_PUBLIC_BACKEND_URL /app/frontend/.env | cut -d= -f2)
TS=$(date +%s)
mongosh --quiet test_database --eval "
db.users.insertOne({user_id:'user_TEST_admin34', email:'test_admin@example.com', name:'TEST_Admin', apple_sub:'test_apple_sub', created_at:new Date().toISOString()});
db.user_sessions.insertOne({session_token:'TEST_admin34_token', user_id:'user_TEST_admin34', created_at:new Date(), expires_at:new Date(Date.now()+86400000)});
print('admin inserted');"
EMAIL="test_iter34_${TS}@example.com"
RESP=$(curl -s -X POST "$URL/api/auth/register" -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"TestPass123!\",\"name\":\"TEST_Iter34\"}")
TOKEN=$(echo "$RESP" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d.get("token") or d.get("session_token"))')
UID_=$(echo "$RESP" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["user"]["user_id"])')
echo "EMAIL=$EMAIL TOKEN=$TOKEN UID=$UID_"
curl -s -X POST "$URL/api/promo/redeem" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"code":"FAMILY2026"}'; echo
mongosh --quiet test_database --eval "
const s=db.scripts.findOne({id:'c0f18e852ad4448b9cd9d7f64fd155a5'},{_id:0});
for (const k of Object.keys(s)) if (k.startsWith('audio_')) delete s[k];
s.id='TEST_kids34_parent'; s.user_id='$UID_'; s.title='TEST_Maya and the Sleepy Bunny'; s.favorite=true; delete s.series_id; delete s.chapter;
db.scripts.insertOne(s); print('inserted kids script brief=' + s.brief);"
echo "$TOKEN" > /tmp/iter34_token
echo "$UID_" > /tmp/iter34_uid
