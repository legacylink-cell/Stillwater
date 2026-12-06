# Stillwater — Meditation App PRD

## Original problem
"whats the process of building an app and have it on the apple store.. lets say i want to test a meditation app.. will you build it and how will it get on the apple store?"

## User choices
- Features: guided session timer + breathing exercise + session history/streaks
- AI: custom meditation script based on mood (Claude Sonnet 5.5, Emergent LLM key, streaming)
- Auth: Emergent-managed Google login
- Design: calm, earthy, minimal (light theme)

## Architecture
- Expo Router (SDK 57) frontend, FastAPI + MongoDB backend
- Collections: users, user_sessions, med_sessions, scripts
- Endpoints: /api/auth/session|me|logout, /api/sessions (GET/POST), /api/stats, /api/meditations/generate (SSE), /api/meditations/{id}

## Implemented (Jun 2026)
- Google login with root-layout auth gate (Stack.Protected)
- Today tab: greeting, streak badge, AI meditation hero card, quick-sit chips (3–20 min)
- AI generator: mood + duration + optional note → streamed script → session
- Session screen: countdown timer, play/pause, finish & save, script reading view, completion screen
- Breathe tab: Box / 4-7-8 / Calm patterns with animated orb; saves sessions ≥30s
- Journey tab: streak, total minutes, sessions, longest streak, history list
- Profile: account info, sign out
- All tests passed (iteration_1)

- Voice narration (Jun 2026): AI meditations read aloud by a calm female voice (OpenAI gpt-4o-mini-tts "coral", fallback tts-1 "shimmer"), audio cached in MongoDB GridFS, played with expo-audio; mute, skip/retry voice, session stretches to fit narration (iteration_3 passed)

- Kids corner (Jun 2026): new Kids tab (Today · Breathe · Kids · Journey; Profile moved to avatar on Today). AI calm stories for ages 4–10 (Claude, kids prompt) read by the same voice in a playful, gentle tone; Balloon / Snake / Bumblebee breathing games (5 rounds, stars, celebration); kids sessions count toward streak with a "Kids" label in Journey
- Premium subscription (Jun 2026): Emergent-managed RevenueCat (entitlement "pro", $9.99/month, $79.99/year). Kids corner + voice narration are Premium; paywall with simulated test purchase, restore purchases; Profile shows Premium status. Details in /app/memory/revenuecat.md (iteration_4 passed)

- Preview-only "unlock everything" switch in Profile (Jun 2026): gated by __DEV__, stored locally (key preview_unlock_all), never present in App Store builds (iteration_5 passed)

- Ambient sounds, story favourites, bedtime routine, free trial (Jun 2026): synthesized loopable rain/ocean/Brahms lullaby (assets/sounds, generator /app/scripts/gen_ambient.py) with chip picker in every session (lullaby default for kids); heart to favourite stories + "Favourite stories" row in Kids tab (PATCH /api/meditations/{id}/favorite, GET /api/meditations?audience=&favorite=); one-tap Bedtime routine (auto balloon breathing → auto bedtime story using saved child name → session with lullaby, or replay a favourite); 7-day trial set on RC products, paywall reads trial from store introPrice (Test Store doesn't expose it, falls back to normal button) (iteration_6 passed)

- Softer meditation voice + quieter background (Jun 2026): TTS voice "shimmer" with soft/breathy/very slow instructions; each phrase recorded separately and stitched with real silences (1.8s phrase, 3.2s paragraph) → MP3 via lameenc; TTS_VERSION=2 re-records old narrations. Ambient sits far below the voice (rain ≈7% volume under voice, ~19% alone) (iteration_7 passed)

- iOS audio crash fix (Jun 2026): removed replace(null) (iOS rejects null AudioSource); players released with pause()+remove() and recreated per source (iteration_8 passed)

- Volume slider, sleep timer, voice picker, playful Kids visuals (Jun 2026): background-volume slider under the voice (saved); lullaby sleep timer 5/15/30 min with 45s fade after kids stories (saved, also in Profile); 5 guide voices (Shimmer, Sage, Coral, Ash, Onyx) with cached samples (GET /api/voices/{voice}/sample.mp3), narration cached per voice (?voice=); Kids tab redesigned with Fredoka font, sky gradient, animated clouds/stars/moon, big rounded colourful cards (iteration_9 passed)

- Branding + new auth (Jun 2026): Stillwater icon (cream feather + ripples on sage, full-bleed; adaptive bg sage; cream splash) generated with GPT Image 1 (/app/scripts/gen_icons.py, finish_icons.py). All Emergent references removed from app; Emergent Google auth replaced with email/password (bcrypt, 30-day session tokens, 429 after 5 failed logins) + Sign in with Apple (JWKS-verified, aud com.stillwater.meditation/host.exp.Exponent); Face ID / Touch ID quick unlock (Profile → Security; lock on cold start and after 5 min away). Bundle ID → com.stillwater.meditation (RevenueCat setup re-run) (iteration_10 passed)

## Backlog
- P0 (user, store side): App Store Connect subscription products + RevenueCat store credentials for real purchases
- P1: free trial (e.g. 7 days) on the subscription
- P1: ambient sounds / bell at start/end (expo-audio)
- P1: background/lock-screen narration (needs native build)
- P2: voice picker (choose between several female/male guides)
- P1: daily reminder (local notification)
- P2: premium subscription for unlimited AI meditations (RevenueCat)
- P2: AI voice narration of scripts (OpenAI TTS)
- P2: saved favourite meditations

## App Store readiness (June 2026)
- ios.config.usesNonExemptEncryption=false in app.json
- Profile "Help & legal": Contact support (mailto), Privacy Policy, Terms of Use
- Paywall links: Apple EULA, Privacy Policy, Terms
- Backend hosts /api/legal/privacy and /api/legal/terms (HTML). Support email + URLs in frontend/src/legal.ts and backend SUPPORT_EMAIL
- Remaining blocker: in-app account deletion (Apple 5.1.1(v))
- DONE: In-app Delete account (Profile → Delete account modal) -> POST /api/auth/delete-account erases user/sessions/scripts/audio; Apple token revoke when APPLE_TEAM_ID/APPLE_KEY_ID/APPLE_PRIVATE_KEY env set (pending user keys). Tested iteration 11.
- DONE (iteration 12): AI consent screen (/ai-consent, Apple 5.1.2(i)) gating generate + narration, Profile → Privacy switch; guest mode ("Try without an account": breathing + timers only); iPhone-only (supportsTablet=false); privacy policy names Anthropic/OpenAI.
- DONE: Voice chip on create + session screens; "Back to previous meditation" after Change mood; distinct ocean sound.
- DONE: FREE_FOR_ALL=true in src/revenuecat.tsx (all features free, Premium UI hidden). Kids breathing cards equal height.
- DONE: Store assets at /app/store_assets (6 screenshots 1320x2868, icon, listing copy) served via /api/store-assets/*; support page /api/legal/support. Listing copy in /app/memory/app_store_listing.md
- DONE: Premium relaunched (FREE_FOR_ALL=false). RevenueCat $9.99/mo, $79.99/yr, 7-day trial. Free users: 3 lifetime AI meditations (free_try flag, voice included), kids = Premium. Fair use: 30 new AI meditations/stories per calendar month (server 429). GET /api/usage. Server 402 when free tries used.
- DONE (iter 15): Profile usage meter (subscribers), Manage subscription link (iOS), Report content flag on session (POST /api/meditations/{id}/report → db.reports, deduped).
- NOT DONE by design: server-side premium checks (RevenueCat playbook forbids server-enforced premium). Legal links stay on own server /api/legal/* until Netlify site serves all pages.
- NEW: Calm Now (/calm-now, free, guests too): 90s co-regulation, ages little(2-5)/big(6-10), bundled narration assets/sounds/calm/*.mp3 (scripts/gen_calm_now.py), auto-advancing steps say→breathe→parent; buttons on Kids tab top + Today.
- NEW: About me (/about-me, 6-step wizard, prompted once after sign-up; Profile → About me). GET/PUT /api/me/about. Check-ins (/checkin; POST/GET /api/checkins). personal_context() appends About me + last 5 check-in moods to adult meditation prompt.
- NEW: On-device reminders (expo-notifications, src/reminders.ts): daily practice (choose time) + evening check-in (opens /checkin). 7-day rolling schedule with messages based on About me reasons. Profile → Reminders. Native build only.
- NEW: Weekly reflection card on Journey (GET /api/reflection/week?tz_offset_min): 7-day minutes bars, moods (check-ins + meditation moods), deterministic gentle note (no AI cost).
- NEW: iOS/Android home-icon quick actions (expo-quick-actions): "Calm now" → /calm-now, "Breathe" → /breathe; useQuickActionRouting in (tabs)/_layout. Native build only.
- PENDING: switch in-app legal links to Netlify (famous-churros-221d34.netlify.app) once privacy/support/terms pages load (currently 404).
- FIX (iter 17): sessions keep running with screen off/app backgrounded (removed AppState pause; lock-screen controls via setActiveForLockScreen; expo-audio enableBackgroundPlayback). Script auto-scrolls with voice progress (timer fallback), pauses 6s after manual drag.

## Jun 2026
- Legal-site folder regenerated cleanly (index landing + privacy/terms/support .html, links fixed for static hosting), zipped at /api/store-assets/legal-site.zip
- iPhone test checklist + App Store privacy answers: store_assets/iphone_test_and_privacy.md

- Journey milestone badges (8, client-side from /stats) in src/components/journey-badges.tsx
- Legal links now Netlify (privacy/terms/support separate sites) in src/legal.ts
- App Store header art 5244x2950 + 3840x1646: /api/store-assets/header.zip (scripts/header_art.py)
- Listing updated for premium launch

- Screenshots 7-10 (Calm Now, badges, check-in, voices) added: /api/store-assets/screenshots-6.3.zip (1206x2622)
- App Preview videos (3, 886x1920 30fps with ambient audio): /api/store-assets/previews.zip (scripts/capture_store.py + build_previews.py)
- Test user user_test0001 name set to Sarah for store captures

- Upgraded Expo SDK 57 -> 58 (expo 58.0.17, RN 0.88, React 19.3, expo-router 58, gesture-handler 3.3). Added expo-asset. Type fixes for RN strict TS. expo-doctor 20/20, iteration_18 ALL PASS

- Fix: tapping a check-in notification left the check-in screen frozen. Notification taps are now queued, de-duplicated by id, cleared, and opened only after signed in + unlocked (_layout.tsx)

- Submission fixes: support page links -> Netlify privacy/terms; paywall always shows price / period + auto-renew line; reviewer notes use applereview@stillwater.app; privacy adds content reports + server logs, Children section rewritten

- RevenueCat identity root-cause fix: identityReady used originalAppUserId (stays $RCAnonymousID after logIn forever). Now boundUser===userId; logIn retries w/ backoff; purchase tries logIn (5s timeout) then buys anyway and relinks; all failures console.warn. Paywall header moved outside ScrollView, iOS sheet no top inset.
- App name fix: CFBundleDisplayName/CFBundleName=Stillwater in ios.infoPlist, version 1.0.1
- Jun 2026: Rating prompt (src/review.ts, expo-store-review, once after 5th completed session), Badge celebration on session-complete (src/components/badge-celebration.tsx, newlyEarned diff of /stats before/after), Adult favourites row on Today (replay free), Server premium check has_premium() via RevenueCat REST v1 + REVENUECAT_SECRET_API_KEY (falls back to client flag if key missing/unreachable)
- Header art v2: misty-lake AI photo background (scripts/gen_header_photos.py + header_art.py), content kept in centre-safe area. Session Return falls back to home; '1 mindful minute' plural fix; 402 'couldn't confirm subscription' when RC says not premium but app thinks subscribed
- In-app vibrant nature photos: src/scenes.ts (16 bundled jpgs in assets/images/scenes via scripts/gen_app_photos.py) on Today hero (time of day), session bg (ambient/kids mood), Breathe bg (pattern), Kids favourite cards
- Scenes colour-graded to app palette (scripts/grade_scenes.py; originals in store_assets/scenes_raw): adults ink/sage/stone/cream 42% + softer sat + matte lift; kids night/lilac/sun 28%
- Fix: purchase not unlocking. customer-info query now runs for anonymous RC user too, update listener always registered, purchase/restore CustomerInfo stored in 'latest' state and used for isSubscribed; isLoading no longer stuck when logIn fails
- Replay: Journey 'Your meditations' row (all saved scripts, replayHref in src/kids.ts) + tappable past-session rows with script_id
- Tabs scroll to top on focus (src/use-scroll-top.ts); Journey library search + mood/favourite chips; app/premium-welcome.tsx after purchase; seasonal Today photos (scripts/gen_seasons.py, scenes.ts SEASONAL, northern-hemisphere months)
- Polish: Journey chips 44px, web search outline off, native-tabs import (non-deprecated). Store screenshots 1-6 recaptured (scripts/capture_store.py core) incl. nature scenes + replay library caption

## Brainwaves (Jun 2026, Premium)
- Sounds tab (app/(tabs)/sounds.tsx): Today · Breathe · Sounds · Kids · Journey. Linked from Breathe and premium welcome/paywall. Today simplified (hero, quick sit, Calm now/check-in, favourites only when present). Opening a meditation stops a running Sounds session (registerSoundsStop). 5 research-backed binaural beats (Delta 2Hz sleep, Theta 6Hz, Alpha 10Hz, Beta 16Hz, Gamma 40Hz) + 3 traditional tones (396/432/528 Hz, labelled "Traditional practice"). Each has "How it helps" info + evidence label + disclaimer.
- Sleep music under a frequency: Tone only / Soft pads / Piano / Rain / Ocean; timer 15/30/60/∞ with 45s fade; saves kind "brainwave" session (≥60s).
- Free users: read all info + 60-second preview, then Unlock → paywall. Session screen has a "Brainwaves" chip row (Premium) layering a tone under any adult meditation.
- Audio: synthesized by /app/scripts/gen_brainwaves.py → assets/sounds/brainwaves/*.mp3, pads.mp3, piano.mp3.
- 3D emotional App Store screenshots: art via scripts/gen_store_art.py (Nano Banana) + scripts/store_3d.py → store_assets/screenshots-3d(.zip). First 3 (search results): Quiet mind, Sleep finally (brainwaves), Bedtime without the battle.
- Lock-screen artwork: GET /api/artwork.png (backend/static/artwork.png, app icon) passed as artworkUrl to setActiveForLockScreen (narrator + Sounds tone). Native-only; needs redeploy + new build.
- Landscape promo images (5244x2950, 3840x2560, 1920x1280): scripts/store_banner.py → store_assets/landscape(.zip). Release notes: store_assets/release_notes_1.0.1.md

## Jun 2026 batch 3
- Sounds tab: whole page scrolls (hero, sleep-music + timer rows, list); only the Play/Unlock bar stays fixed above tabs (shows wave + bed/timer status).
- Write my meditation: footer rides above keyboard (KeyboardStickyView), Done key closes keyboard, Create always tappable; without a mood shows hint + scrolls up.
- Lock-screen artwork: bundled assets/images/lock-artwork.png via expo-asset localUri (fallback /api/artwork.png) through showOnLockScreen(); refreshLockScreen() re-sends metadata after play.
- Promo codes: PROMO_CODES list in server.py synced on startup (STILLWATER30 30d/500, FRIENDS90 90d/100, VIPYEAR 365d/20). POST /api/promo/redeem; user.promo_premium_until; has_premium() honours it; frontend isSubscribed includes promoActive. Redeem screen /redeem (paywall "Have a promo code?", Profile "Redeem a promo code").
- Smart reminders: src/reminders.ts builds a per-user pool (About Me reasons weighted, time-of-day, kids names, style, first name, last Sounds wave), no repeats until pool used, deep links (/sounds?wave=…, /breathe, /calm-now, /generate?mood=…).
- Store: scripts/store_pano.py → screenshots 1-3 one continuous panorama (search results); previews now 1_personal_meditation, 2_sounds_sleep, 3_kids_calm_now (store_assets/previews.zip).
- Promo dashboard /admin-promo (Profile → "Promo code dashboard", only is_admin): create code (length 1w/1m/3m/1y/lifetime, max uses), pause/resume, see who redeemed (name/email/date/active), remove someone's promo Premium. API: GET/POST /api/admin/promo, PATCH /api/admin/promo/{code}, POST /api/admin/promo/revoke. Admins = ADMIN_EMAILS env (default design@mozeid.com, 6zj69hgnjs@privaterelay.appleid.com). Startup seeding uses $setOnInsert so dashboard edits persist.
- Lock-screen artwork now = the meditation's nature scene (session: kids/ambient scene; Sounds: wave.scene) via showOnLockScreen(p, title, sceneModule); app icon fallback.
- Lock-screen pause fix (iter 28-30): session mirrors narrator playbackStatusUpdate (external pause/play → ambient+tone+timer); after narration ends, lock screen handed to tone/ambient player and mirrored. Sounds: setToneListener mirrors tone pause/play to bed + timer; in-app Pause/Resume + Stop buttons; stale tone players ignored.
- Voices (Jun 2026): 5 women only — Maya (coral, default), Lena (shimmer), Elise (sage), Nora (nova), Claire (alloy). gpt-4o-mini-tts with "real woman teacher" instructions + per-voice persona; each paragraph recorded in one take (natural prosody), TTS_VERSION=3 re-records lazily. Old ash/onyx prefs migrate to Maya.
- About me: "Who are you in your days" is multi-select (stored comma-separated in role, max 200) + custom words.
- Voices v4 (ElevenLabs, ELEVENLABS_API_KEY in backend env; Creator plan 131k chars/mo): natasha (default), charlotte, leona, mira, trinity = shared-library meditation/sleep voices. narrate(): ElevenLabs per paragraph with previous_text/next_text; on any failure the WHOLE narration falls back to OpenAI gpt-4o-mini-tts (mapped voice) — never mixed. TTS_VERSION=4. Old prefs migrate to natasha. Calm Now clips re-recorded with Natasha.
- Music beds piano/pads/lullaby generated with ElevenLabs Music (scripts/gen_music_el.py). Rain/ocean still synthesized (Sound Effects permission missing on key → 401).
- Kids stories never repeat: fresh_story_brief() picks an unused guide+place combo per family (stored as scripts.brief) and lists past titles to avoid.
- Jun 2026 v5: ElevenLabs ONLY for narration (no OpenAI fallback; failures → 502, nothing cached). Global ELEVEN_SEM(3). Log "narration elevenlabs voice=… chars=…".
- Voices split: meditation guides natasha/charlotte/trinity (prefs.voice), Kids storytellers mira/leona (prefs.kidsVoice, default mira). /voices screen has two sections; VoiceChip/VoiceList take kids prop.
- Rain/ocean now ElevenLabs Sound Effects (real-sounding), piano/pads/lullaby ElevenLabs Music. Story guides and places rotate separately.
- Owner dashboard (/admin-promo): Voice usage card (GET /api/admin/voice-usage → ElevenLabs subscription used/limit/reset + narrations this cycle from db.audio_log). Guard: non-admin new narrations return 503 when remaining - chars < ELEVEN_RESERVE_PCT (default 5%) of limit; admin never limited.
- Sleep now: Sounds hero button + Today quick action (/sounds?sleep=1&t=…) → Delta + soft pads, 30-min fade (free: 60s preview).
- Story series: generate body continue_from (kids) → same character/world, new adventure, "Chapter N:" title; scripts.series_id/chapter. "Next chapter" under Kids favourites and on kids session complete screen; banner on /generate.
- Iter 35 fixes: sleep "Sweet dreams" screen has Next chapter (white on navy); 503 voice-reserve message shown, Retry hidden; next chapter keeps mood/duration and survives AI consent; server continues from newest chapter in series and enforces "Chapter N:" prefix; Today quick actions stacked icon+label.
- Store kit 1.0.3: 7 3D screenshots (adds 2_sleep_now, 3_story_series) in screenshots-3d (1320x2868) + -6.3 (1206x2622); zip store_assets/Stillwater_1.0.3_store_kit.zip served at GET /api/download/store-kit.zip. App version 1.0.3.
- Fix: check-in (opened from notification) stuck faded — removed reanimated entering FadeIn on first view of checkin.tsx and calm-now.tsx (freezes when app is waking).
- Iter 37: Kids Next chapter = navy pill; Journey MoodTrend card (GET /api/checkins/trend, 6 weekly stacked bars lighter/heavier); redeem error uses theme errorText #9E4F44; next chapters open with 'Last time,' recap; fixed kids moods leaking into adult weekly reflection (coll.name check).
- Voices: added Lumiere (EL 3Tw8C9N2okjMpXowdRPp); Charlotte + Lumiere now for:'both' (adult guide + kids storyteller). voices.ts uses for: adults|kids|both.
- Owner Users page: /admin-users (link on Owner dashboard), GET /api/admin/users (admin only) — totals, new/active 7d/30d, subscribers (RevenueCat), promo; list name/email/joined/last active/sign-in/plan. users.last_active written in get_current_user (15-min throttle). Never returns about/kids/notes.
- Users page moved OUT of app to web: GET /api/owner (backend/owner_page.html), POST /api/owner/login (OWNER_DASHBOARD_PASSWORD secret, hmac compare, 10 fails→15min lock, httpOnly cookie owner_session path /api/owner, 12h, sha256 in db.owner_sessions), GET /api/owner/users, POST /api/owner/logout. /admin/users + admin-users.tsx removed; promo/voice usage stay in app.
- Owner Users report excludes test/demo (example.com, test.com, *.test, stillwater.app, user_test*, local 'test*'), owner admin accounts, and report_hidden users; 'Hide'/'Show again' via POST /api/owner/users/{id}/hide; left_out list returned. Owner endpoints reject foreign Origin (403).
- Fix: owner page 'Not allowed' in prod — same-origin check now uses Sec-Fetch-Site + Origin vs Host/X-Forwarded-Host.
- Website stillwatercalmandsleep.com: legal.ts PRIVACY=/privacy, SUPPORT=/support, TERMS=Apple EULA; Profile 'Stillwater website' row; paywall duplicate Terms link removed. Website image pack scripts/web_images.py → store_assets/website.zip, GET /api/download/website-images.zip
- Kids story variety: KIDS_PROMPT rewritten; story blueprint rotates guide/place/shape(16)/POV(4)/opening(7)/tone + avoids recent first lines; brief = guide|place|shape|pov|opening. Narration pacing: split_phrases(min_chars) merges short paragraphs (kids 550, adults 160); EL settings stability 0.8 kids/0.68 adults, style 0, speed 0.9/0.88. Natasha now for:'both'.
- iOS 26 Liquid Glass icon: frontend/assets/Stillwater.icon (icon.json solid sage fill + Assets/feather.png cream glyph, glass layer); app.json ios.icon points to it; root icon.png unchanged (Android/web). Prebuild verified.
- icon.json: flat (glass false, no shadow/specular/translucency) per user: clean, no frame.
- Kids story style picker on /generate (kids, not chapters): Surprise me/Mystery/Funny/Magical/Adventure/Cosy, remembered in storage 'kids_story_style'; backend GenerateRequest.story_style → STORY_STYLES narrows shapes + sets tone. Title-line reinforcement in blueprint. Dark icon: icon.json fill-specializations dark navy #1E2840; preview store_assets/app-icon-dark-preview.png
- American English: all UI/prompt strings converted (favorite, cozy, nighttime, canceled, mom, harbor, neighborhood, fall); story style id 'cozy' (old stored 'cosy' mapped); LLM prompts require American English.
