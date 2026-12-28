# ANYA

> **Your Intelligent AI Companion.**

ANYA is a production-oriented AI assistant built across **5 tested phases** — all **complete** (`v0.5.0`).

- **Phase 1 *(Done)*** — React/Vite/TypeScript/Tailwind UI foundation + FastAPI skeleton + SQLAlchemy isolated models.
- **Phase 2 *(Done)*** — Google Gemini streaming (`google-genai`: `gemini-3.5-flash-lite` / `gemini-3.5-flash`), SSE protocol, SQLite persistence, model selector, system instructions, stop & regenerate.
- **Phase 3 *(Done)*** — Argon2id authentication, HttpOnly JWT access cookies + SHA-256 rotated refresh sessions (replay theft detection), public registration, Resend email verification & reset, CSRF origin check, rate limiting, Alembic migrations, strict per-user isolation.
- **Phase 4 *(Done)*** — Secure per-user PDF/TXT/MD/CSV/JSON uploads (`pypdf`), overlapping chunking, pure-Python BM25 + phrase RAG retrieval with persisted inline citations, and magic-byte-verified image uploads sent natively to Gemini multimodal.
- **Phase 5 *(Done)*** — Cross-browser `MediaRecorder` + Gemini audio transcription (`POST /api/v1/voice/transcribe`) & Web Speech TTS playback (with speed control), pure-Python Naive Bayes + bigram ML intent classifier (`messages.intent_label`), and role-protected Admin Dashboard & analytics.
- **Design System *(Electric & Monochrome Themes)*** — Two centralized CSS-token themes with zero-flash load and per-account SQLite persistence: **Electric** (default: Electric Lime `#B5F800` highlights, Bright Blue `#0036FF` primary actions, Black `#000000`, White `#FFFFFF`) and **Monochrome** (pure Black `#000000`, White `#FFFFFF`, and neutral greys `#F5F5F5`, `#E5E5E5`, `#777777`, `#333333`). Typography uses **Manrope** (headings), **DM Sans** (UI/body), and **JetBrains Mono** (code blocks).

---

## Prerequisites

- **Node.js** `20+` (verified with `v22.20.0`) & **npm** `10+`
- **Python** `3.11` (verified with `3.11.9`)
- **Google Gemini API key** (Google AI Studio) for live AI responses & vision
- **Resend API key** *(optional for dev)* for verification & password reset emails

---

## Quick Start

### 1. Environment Configuration

Copy `.env.example` to `.env` in the repository root and configure:
- `SECRET_KEY` (minimum 32 random chars: `python -c "import secrets; print(secrets.token_urlsafe(48))"`)
- `GEMINI_API_KEY` (server-side only; never commit `.env` or prefix with `VITE_`)
- `GEMINI_DEFAULT_MODEL=gemini-3.5-flash-lite`
- `RESEND_API_KEY` *(optional for dev email flows)*

### 2. Backend (FastAPI + SQLite + Alembic)

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements-dev.txt

# Apply Alembic migrations (0001_phase3_auth -> 0002_phase4_rag -> 0003_themes)
alembic upgrade head

# Run full test suite (21 tests)
python -m pytest -v

# Start development server
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

#### Promoting an Admin User

New accounts always register as `role="user"` (self-promotion is blocked). To promote your own registered account to access the **Admin Dashboard**:

```powershell
cd backend
.\.venv\Scripts\python.exe scripts\promote_admin.py you@example.com
```

### 3. Frontend (React + Vite + TypeScript)

```powershell
cd frontend
npm install
npm run dev
```

- App URL: `http://127.0.0.1:5173`
- API Health: `http://127.0.0.1:8000/api/v1/health`
- Swagger Docs (dev only): `http://127.0.0.1:8000/docs`
- Production build check: `npm run build`

---

## API Overview (`/api/v1`)

- **Health:** `GET /health`
- **Auth:** `POST /register`, `/login`, `/refresh`, `/logout`, `/logout-all`, `/verify-email`, `/resend-verification`, `/forgot-password`, `/reset-password`, `/change-password`, `GET /me`, `PATCH /profile`
- **Conversations & Streaming:** `GET/POST /conversations`, `GET/PATCH/DELETE /conversations/{id}`, `POST /conversations/{id}/messages/stream`, `POST .../regenerate/stream`, `POST .../stop`
- **Documents & Vision:** `POST/GET/GET {id}/DELETE {id} /documents`, `POST /documents/search`, `POST /attachments/image`, `GET /attachments/{id}/content`, `DELETE /attachments/{id}`
- **Voice & ML Intents:** `POST /voice/transcribe` (in-memory audio transcription via Gemini), `POST /intents/classify` (plus automatic tagging of `messages.intent_label` on every user prompt)
- **Settings:** `GET/PATCH /settings`
- **Admin *(RBAC: `role="admin"` only; returns `403` otherwise)*:** `GET /admin/overview`, `GET /admin/users`, `PATCH /admin/users/{id}`

---

## Security Highlights

- Zero hardcoded secrets; `GEMINI_API_KEY`, `RESEND_API_KEY`, and `SECRET_KEY` stay strictly server-side with `repr=False`.
- Argon2id password hashing + timing-equalized dummy verify on unknown emails.
- HttpOnly, `SameSite=Lax` short-lived JWT access cookies + SHA-256 hashed rotating refresh sessions with replay theft revocation.
- Origin CSRF check on cookie-authenticated unsafe requests + sliding-window rate limiting on auth routes.
- Strict per-user isolation on every conversation, message, document, chunk, image attachment, and setting query.
- Magic-byte image sniffing (SVG/HTML rejected), PDF header verification, path-traversal guards, and `X-Content-Type-Options: nosniff`.
- Admin self-lockout protection and server-side RBAC enforcement.
