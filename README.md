# TRION — Two Friends. One You.

**TRION** is a dual-companion interactive AI platform where a user converses face-to-face with two independent virtual friends in a shared 3D studio environment, featuring real-time voice synthesis, viseme lip-sync, 8 seasonal morning/night scenes, consented memory, an admin telemetry dashboard, and strict database-isolated **Private Mode**.

---

## Brand Concept
- **TRI**: Two independent AI companions + One user.
- **ON**: Live, continuous, natural interaction.
- **Palette**: Midnight Navy (`#111522`), Deep Navy (`#252C40`), Silver (`#B9C0CE`), Pearl White (`#F4F5F7`).

---

## Architecture & Directory Structure

```text
trion/
├── .github/workflows/ci.yml   # Automated backend pytest + frontend build CI
├── apps/
│   ├── web/                   # Next.js 15 + React 18 + TypeScript + Tailwind + R3F/Three.js (Vercel Root)
│   └── mobile/                # React Native + Expo Router TypeScript client
├── services/
│   └── api/                   # Python FastAPI + SQLAlchemy 2.x + Alembic + WebSockets
│       ├── app/
│       │   ├── api/v1/        # auth, users, characters, chat, private_mode, memory, voice, scenes, admin
│       │   ├── ai/            # OpenAI / Gemini / Demo-Mock LLM & TTS/STT adapters
│       │   ├── orchestrator/  # Dual-agent turn manager & natural Private Mode intent detector
│       │   ├── core/          # Config, Argon2id + JWT, sliding-window rate limiter, security headers
│       │   └── db/            # 20 relational tables + global catalog seed
│       ├── alembic/           # Migration environment
│       └── tests/             # pytest API + Private Mode isolation + Admin RBAC tests
├── docker-compose.yml         # Local PostgreSQL 16 + Redis 7
└── .env.example               # Environment variables template (never commit .env)
```

---

## External APIs & Mock vs Live Behavior

| Capability | Live Provider Options | Behavior Without API Key |
|---|---|---|
| **Dual AI Brain** | `OPENAI_API_KEY` (`gpt-4o-mini`) or `GEMINI_API_KEY` (`gemini-2.5-flash`) | Runs in **Demo/Mock AI mode** (`AI_PROVIDER=mock`), explicitly labeled in `/health` and UI badges. |
| **Voice TTS / STT** | OpenAI (`gpt-4o-mini-tts` + `whisper-1`) or ElevenLabs | Uses Browser Web Speech API + deterministic phoneme visemes (`VOICE_PROVIDER=mock`). |
| **3D Avatars** | Custom Blender `.glb` rigged avatars (`model_asset_url` slot) | Built-in procedural R3F rigged male/female avatars with blink, viseme lip-sync, gestures, and WebGL-unavailable 2D fallback. |

---

## Local Setup & Running

### 1. Database & Redis (Optional for local dev — SQLite async works out-of-the-box)
```bash
docker compose up -d
```

### 2. Backend (FastAPI)
```bash
cd services/api
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp ../../.env.example .env
uvicorn app.main:app --reload --port 8000
```
Run backend tests:
```bash
pytest -v
```

### 3. Web Frontend (Next.js — Vercel Root)
```bash
cd apps/web
npm install
# Set NEXT_PUBLIC_API_URL=http://localhost:8000 in apps/web/.env.local
npm run dev
```

### 4. Mobile App (Expo)
```bash
cd apps/mobile
npm install
npx expo start
```

---

## Private Mode Security Guarantee

When Private Mode is triggered (via UI button or natural language like *"Qulog'ingni yopib tur, senga aytadigan sirim bor"*):
1. A dedicated `private_conversations` scope and isolated `private_messages` table are used.
2. Messages sent in Private Mode are **never** written to shared `messages`, shared `user_memories`, or `audit_logs` content.
3. Attempting to query private messages as the excluded companion (`character_id != allowed_character_id`) returns `403 Forbidden`.
4. Visually, the excluded companion covers both ears and steps back into shadow.

---

## Deployment Guide

### Frontend -> Vercel
1. Connect GitHub repository `dnasriddinova087-create/trion` in Vercel.
2. Set **Root Directory** to `apps/web`.
3. Framework Preset: **Next.js** (`npm run build`).
4. Configure Environment Variables in Vercel:
   - `NEXT_PUBLIC_API_URL` = your deployed FastAPI HTTPS URL (e.g. `https://trion-api.onrender.com`)
   - `NEXT_PUBLIC_WS_URL` = your deployed FastAPI WSS URL (e.g. `wss://trion-api.onrender.com`)

### Backend & PostgreSQL -> Render / Railway / Fly.io
1. Provision Managed PostgreSQL (e.g. Neon, Supabase, or Render PostgreSQL) and Redis.
2. Deploy `services/api` using `services/api/Dockerfile` (or `uvicorn app.main:app --host 0.0.0.0 --port $PORT`).
3. Set `DATABASE_URL` (`postgresql+asyncpg://...`), `TRION_SECRET_KEY`, `TRION_CORS_ORIGINS` (your Vercel domain), and optional `OPENAI_API_KEY` / `GEMINI_API_KEY`.
4. Verify `GET /health` returns `{"status": "ok"}`.
