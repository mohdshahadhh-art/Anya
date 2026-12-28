# ANYA — Project Explanation & Presentation Guide

> **Tagline:** *Your Intelligent AI Companion.*  
> **Version:** `v0.5.0` (All 5 planned phases complete + Electric/Monochrome design system overhaul)  
> **Companion Deck:** [ANYA_Presentation.pptx](./ANYA_Presentation.pptx) (10 slides)

---

## 1. Executive Summary

**ANYA** is a full-stack, privacy-focused AI assistant web application built incrementally across five tested engineering phases rather than as a fragile one-shot demo. It pairs a responsive **React 19 + TypeScript + Tailwind CSS v4** interface with a **FastAPI + SQLAlchemy 2.0 + SQLite** backend powered by **Google Gemini** (`google-genai`), private per-user **Retrieval-Augmented Generation (RAG)**, **multimodal image understanding**, **voice input/output**, a **pure-Python ML intent classifier**, **production-grade authentication**, and a **role-protected Admin Dashboard**.

### Core Problems ANYA Solves
1. **Fragmented AI tools:** Combines multi-turn chat, code highlighting, document Q&A with citations, image analysis, and voice inside a single cohesive workspace.
2. **Weak privacy & isolation:** Unlike single-user demos or client-side API key wrappers, ANYA stores every secret strictly server-side and isolates every conversation, document, chunk, image, and setting by verified user identity.
3. **Lack of grounding:** Uploaded documents are indexed per user and searched using hybrid BM25 + phrase retrieval so answers include clickable source excerpts, filenames, page numbers, and scores.
4. **Inconsistent theming:** Supports two centralized CSS-token themes — **Electric** (default) and **Monochrome** — with zero-flash load and account-level persistence across logout and login.

---

## 2. Technology Stack

| Layer | Technologies | Why Chosen |
| --- | --- | --- |
| **Frontend** | React 19, Vite 6, TypeScript, Tailwind CSS v4, Lucide Icons, Markdown + `highlight.js` | Fast HMR, strict type safety, zero-runtime utility styling with centralized CSS variables |
| **Typography** | `Manrope` (headings), `DM Sans` (body/UI), `JetBrains Mono` (code) | Editorial contrast and crisp code readability |
| **Backend** | Python 3.11.9, FastAPI, Pydantic v2, Uvicorn | Async SSE streaming, strict request/response schema validation, auto-generated OpenAPI docs |
| **Database** | SQLite (dev) + SQLAlchemy 2.0 ORM + Alembic migrations (`0001` → `0003`) | Zero-setup local durability, portable UUID keys, easy future upgrade to PostgreSQL |
| **AI & Multimodal** | Official `google-genai` SDK (`gemini-3.5-flash-lite` default, `gemini-3.5-flash`) | Native async streaming, multimodal image parts, in-memory audio transcription |
| **RAG & ML** | `pypdf`, custom chunking (`900`/`150` overlap), BM25 + phrase search, Multinomial Naive Bayes + n-gram classifier | Zero heavyweight vector-DB/ML-runtime overhead, deterministic sub-millisecond classification |
| **Security & Auth** | `argon2-cffi` (Argon2id), `pyjwt` (HttpOnly cookies), SHA-256 refresh rotation, Resend API | Defense-in-depth auth, CSRF origin checking, sliding-window rate limiting |
| **Testing** | `pytest` (21 tests), `tsc -b && vite build`, headless Chrome CDP visual verification | Automated backend invariants + real browser visual and persistence verification |

---

## 3. Phased Development Summary

| Phase | Scope | Status |
| --- | --- | --- |
| **Phase 1** | React/Vite/TS/Tailwind UI foundation, collapsible sidebar, chat UI, FastAPI skeleton, health endpoint, CORS, centralized error envelopes, SQLAlchemy model foundation | Complete |
| **Phase 2** | Real `google-genai` async SSE streaming, multi-turn context (`max_context_messages=24`), model allowlist selector, custom system instructions, Stop & Regenerate, SQLite persistence | Complete |
| **Phase 3** | Public registration, Argon2id hashing, HttpOnly JWT access cookies, SHA-256 rotated refresh sessions with replay-theft revocation, Resend email verification & reset, CSRF origin check, rate limiting, Alembic `0001_phase3_auth`, strict per-user isolation | Complete |
| **Phase 4** | Per-user document library (PDF, TXT, MD, CSV, JSON up to 15 MB), `pypdf` extraction, overlapping chunking, hybrid BM25 + phrase RAG with persisted citations, magic-byte-verified image uploads sent natively to Gemini multimodal, Alembic `0002_phase4_rag` | Complete |
| **Phase 5** | Cross-browser `MediaRecorder` + Gemini in-memory STT (`POST /api/v1/voice/transcribe`), Web Speech TTS playback (`0.85x–1.5x`), pure-Python Naive Bayes + bigram ML intent classifier (`messages.intent_label`), RBAC Admin Dashboard + `promote_admin.py` CLI | Complete |
| **Design System** | Full dual-theme overhaul: **Electric** (default: `#B5F800` lime, `#0036FF` blue, `#000000`, `#FFFFFF`) and **Monochrome** (pure greyscale `#000000`, `#FFFFFF`, `#F5F5F5`, `#E5E5E5`, `#777777`, `#333333`), zero-flash inline loader, Alembic `0003_themes` | Complete |

---

## 4. Slide-by-Slide Presenter Guide

Use these talking points alongside [ANYA_Presentation.pptx](./ANYA_Presentation.pptx). Speaker notes are also embedded inside every slide.

- **Slide 1 — Front Page (Title Slide):** Academic cover with VTU and KVGCE corner logo placements, project title (`ANYA — Your Intelligent AI Companion`), Team Name, and Team Members with USN table.
- **Slide 2 — Table of Contents:** Clean structured index mapping Slides `03–10`.
- **Slide 3 — Introduction:** Introduce ANYA's purpose, real Gemini + private SQLite workspace, dual themes (Monochrome shown throughout the slides), and key metrics (`5` phases, `10` routers, `9` ORM models).
- **Slide 4 — Problem Statement & Objectives:** Contrast fragmented/insecure AI demos against ANYA's five engineering objectives and five-phase completion timeline.
- **Slide 5 — System Architecture & Tech Stack:** Trace a request left-to-right across the 4-tier architecture (Frontend → FastAPI Gateway → Core Services → SQLite & File Store) and summarize the stack table.
- **Slide 6 — AI Chat, Streaming & Code Highlighting:** Walk through the Monochrome live Gemini screenshot showing async SSE streaming, syntax-highlighted code block, expanded RAG citation, and Listen audio bar.
- **Slide 7 — Private Documents, RAG & Image Vision:** Walk through the 6-step RAG pipeline (`Upload → Validate → Extract → Chunk → Retrieve → Cite`), BM25 + phrase ranking, and magic-byte-verified Gemini image vision.
- **Slide 8 — Security, Authentication & User Isolation:** Highlight the 6 security mechanisms (Argon2id hashing, HttpOnly JWT + SHA-256 refresh rotation with theft revocation, CSRF origin check + rate limiting, strict per-user isolation, Resend email tokens, and zero hardcoded secrets).
- **Slide 9 — Voice I/O, ML Intent Classifier & Admin Panel:** Explain `MediaRecorder` + in-memory Gemini STT / Web Speech TTS, the 8-class pure-Python Multinomial Naive Bayes intent classifier, and the RBAC Admin Dashboard.
- **Slide 10 — Testing, Mobile View & Conclusion:** Close with verified metrics (`21/21` pytest passing, `0` build/console errors, `3` Alembic migrations, `100%` Monochrome neutrality), mobile `390×844` screenshot, conclusion, and future scope.

---

## 5. Deep-Dive: Key Subsystems

### 5.1 Real-Time Streaming Chat (SSE)
- Frontend submits a prompt to `POST /api/v1/conversations/{id}/messages/stream`.
- Backend authenticates the user, verifies conversation ownership, classifies the prompt's intent via the ML classifier, optionally retrieves top-`k` (`4`) RAG chunks from selected documents, and loads up to `24` recent context messages plus any attached images.
- `google-genai` streams tokens asynchronously; FastAPI emits Server-Sent Events (`meta`, `token`, `sources`, `done`, or honest `error` events).
- **Stop** cancels the stream cleanly and persists partial assistant content with `status="stopped"`; **Regenerate** slices history strictly before the target message and streams a fresh response.

### 5.2 Retrieval-Augmented Generation (RAG) & Vision
- Accepted document formats: `.pdf` (`pypdf`, header-verified, up to 150 pages), `.txt`, `.md`, `.csv`, `.json` (max 15 MB, max 500 chunks/document).
- Documents are stored per user under `data/uploads/{user_id}/` with path-traversal guards.
- Text is split into overlapping chunks (`rag_chunk_size=900`, `rag_chunk_overlap=150`) and ranked using pure-Python **BM25 + phrase matching**.
- Citations (`document_id`, `filename`, `chunk_index`, `page_number`, `score`, `excerpt`) are persisted with the assistant message so reopening older chats preserves sources.
- Images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, max 10 MB) are validated via magic bytes (SVG/HTML blocked), served with `X-Content-Type-Options: nosniff`, and forwarded natively to Gemini multimodal.

### 5.3 Authentication & Multi-User Isolation
- **Passwords:** Hashed with **Argon2id**; login executes a dummy verify on unknown emails to prevent timing-based user enumeration.
- **Sessions:** Short-lived JWT access cookie (`15` min) + rotating refresh cookie (`14` days). Only SHA-256 hashes of refresh tokens live in SQLite. Replaying a rotated refresh token triggers theft detection and revokes every session for that user.
- **Email flows:** Resend API handles verification and password reset links with single-use hashed tokens (`email_verify_expire_hours=24`, `password_reset_expire_hours=1`). In dev sandbox mode (`onboarding@resend.dev`), ANYA honestly reports `email_sent: false` if delivery is restricted rather than faking success.
- **Protections:** `Origin` CSRF validation on cookie-authenticated unsafe methods, sliding-window rate limits on auth routes, `extra="forbid"` on update schemas so clients can never inject `user_id` or `role`.

### 5.4 Voice Input/Output & ML Intent Classifier
- **Voice STT:** Records audio locally via `MediaRecorder` and posts in-memory to `POST /api/v1/voice/transcribe`, where Gemini transcribes it without writing audio to disk. A cleanup filter strips placeholder tags like `<noise>` and `[silence]`.
- **Voice TTS:** Built-in `AudioPlayerBar` uses the browser Web Speech API with play/pause/stop and `0.85x–1.5x` speed controls.
- **ML Intent Classifier:** Pure-Python Multinomial Naive Bayes + n-gram model trained deterministically on a curated corpus spanning 8 assistant intents:
  `code_help`, `explanation`, `document_qa`, `image_analysis`, `writing_editing`, `planning_architecture`, `greeting_chitchat`, `general_question`.
  Infers in sub-millisecond time with zero external ML framework dependencies.

### 5.5 Dual Theme System (`Electric` & `Monochrome`)
- Implemented strictly via CSS custom properties in `frontend/src/index.css` mapped into Tailwind v4 `@theme inline`.
- **Electric (Default):** `#B5F800` Electric Lime (black text), `#0036FF` Bright Blue (white text), `#000000`, `#FFFFFF`, crisp neutral greys, dark `#0D0D0D` code blocks with lime keywords.
- **Monochrome:** Pure `#000000`, `#FFFFFF`, `#F5F5F5`, `#E5E5E5`, `#777777`, `#333333` across every surface, badge, chart bar, alert, and `#F5F5F5` code block (bold black keywords). Zero colorful pixels.
- An inline script in `frontend/index.html` sets `data-theme` before React mounts to eliminate theme flash. Saving updates both `localStorage` and `PATCH /api/v1/settings` in SQLite; `App.tsx` applies `remote.theme` on login so preferences follow each account across devices and logout/login cycles.

### 5.6 Admin Dashboard & RBAC
- All accounts register as `role="user"`. Elevation happens only via the CLI helper `backend/scripts/promote_admin.py <email>`.
- Protected routes (`/api/v1/admin/overview`, `/api/v1/admin/users`, `PATCH /api/v1/admin/users/{id}`) return `403 Forbidden` to non-admins and block self-demotion/self-deactivation.
- Displays live KPIs (users, conversations, RAG chunks/images, Gemini token totals), 14-day UTC message activity bar chart, ML intent distribution, model usage, and user management actions.

---

## 6. Database & API Overview

### Database Migrations (Alembic)
1. `0001_phase3_auth` — Users, user settings, conversations, messages, refresh sessions, email verification/password reset tokens.
2. `0002_phase4_rag` — Documents, document chunks, image attachments, persisted message sources/citations.
3. `0003_themes` — Migrates existing legacy theme strings to `'electric'` and sets `server_default='electric'`.

### API Router Modules (`/api/v1`)
`health`, `auth`, `conversations`, `messages`, `documents`, `attachments`, `intents`, `voice`, `settings`, `admin`.  
Interactive OpenAPI documentation is available at `http://127.0.0.1:8000/docs` in development mode.

---

## 7. Verification Summary

- **Automated Backend Suite (`pytest`):** **21 / 21 passing** — covers health & CORS, auth guardrails, conversation CRUD, `user_id` spoofing rejection, Gemini SSE streaming / stop / regenerate / unconfigured error handling, Argon2id hashing, email verification replay rejection, multi-user data isolation, refresh rotation & theft revocation, CSRF rejection, rate limiting, theme default/persistence/legacy normalization, PDF upload & RAG search, image vision + cross-user isolation, ML intent classifier, Admin RBAC & self-lockout protection, and voice transcription.
- **Production Frontend Build:** `tsc -b && vite build` passes cleanly with zero TypeScript errors (`dist/` generated in ~5 seconds).
- **Headless Chrome CDP Audit:** Verified Electric and Monochrome themes across Login, Create Account, Welcome, Active Chat (live Gemini RAG response + citation + syntax-highlighted code block + Listen bar), Documents & RAG, Settings (all tabs), Admin Dashboard, and mobile (`390×844`) + drawer — `0` console errors, `0` page errors, all 3 webfonts loaded, zero color leakage in Monochrome, and confirmed theme persistence after logout → `localStorage.clear()` → login.

---

## 8. How to Run & Live Demo Commands

```powershell
# Backend (Terminal 1)
cd C:\Users\MOHAMMED SHAHAD\.gemini\antigravity\scratch\anya\backend
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# Frontend (Terminal 2)
cd C:\Users\MOHAMMED SHAHAD\.gemini\antigravity\scratch\anya\frontend
npm run dev
```

- **App:** `http://127.0.0.1:5173`
- **Health:** `http://127.0.0.1:8000/api/v1/health`
- **Promote an Admin:** `.\.venv\Scripts\python.exe scripts\promote_admin.py you@example.com`

---

## 9. Common Presentation / Viva Q&A

1. **Why SQLite instead of PostgreSQL?**  
   SQLite provides zero-dependency local persistence with portable UUID keys, SQLAlchemy 2.0 ORM abstractions, and Alembic migrations — making a later switch to PostgreSQL + `pgvector` straightforward without rewriting application logic.
2. **Why SSE instead of WebSockets for AI chat?**  
   AI responses are unidirectional streams after an HTTP POST prompt. Server-Sent Events work seamlessly over standard HTTP with HttpOnly cookie auth, CORS/CSRF protections, easy proxy compatibility, and simpler reconnection/cancellation than WebSockets.
3. **Why build a custom Naive Bayes classifier instead of calling Gemini for intent?**  
   Zero extra API latency, zero token cost, deterministic output, and instant tagging on every user message even before calling the LLM.
4. **How do you prevent theme flash on page refresh?**  
   A synchronous inline script in `index.html` reads `localStorage` and applies `data-theme` on `<html>` before stylesheets/React mount; once authenticated, `App.tsx` syncs `remote.theme` from SQLite.
5. **What stops a user from reading another user's chats or PDFs?**  
   Every database query filters by the server-verified `current_user.id` extracted from the HttpOnly JWT cookie (never from request JSON), update schemas forbid `user_id`, and uploaded files live under isolated per-user directories.
6. **What is next on the roadmap?**  
   PostgreSQL + `pgvector` hybrid semantic search, custom verified Resend sender domain, Docker/cloud deployment with HTTPS `Secure` cookies, automated CI/CD, and optional neural streaming TTS.
