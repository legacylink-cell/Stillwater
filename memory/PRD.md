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

## Backlog
- P1: ambient sounds / bell at start/end (expo-audio)
- P1: background/lock-screen narration (needs native build)
- P2: voice picker (choose between several female/male guides)
- P1: daily reminder (local notification)
- P2: premium subscription for unlimited AI meditations (RevenueCat)
- P2: AI voice narration of scripts (OpenAI TTS)
- P2: saved favourite meditations
