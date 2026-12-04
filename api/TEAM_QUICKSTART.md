# SellerOS backend team quickstart

This is a backend integration candidate for the existing SellerOS repository.
Review/merge the included files on the team's integration branch. The frontend,
real AI adapters and production deployment still need their respective checks.
The handoff bundle does not publish or push anything to GitHub.

## Prerequisites and checks

- Python 3.14 (3.12 cannot run this backend), Java 21, Firebase CLI 15.37.0.
- Gitleaks 8.24.3 on PATH for the scanner-integrity test and security gate. Local tool binaries are not
  distributed in the source bundle.
- Run from the repository root. Use a fresh virtual environment for your machine;
  do not copy another developer's .venv.

Windows CMD:

```cmd
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe scripts/project.py setup
.\.venv\Scripts\python.exe scripts/project.py lint
.\.venv\Scripts\python.exe scripts/project.py test
.\.venv\Scripts\python.exe scripts/project.py security
```

The source was tested in the current Windows environment. Remote CI, a fresh
teammate installation and other operating systems have not been certified by
that result. See README.md in this directory for the other test commands.

## Run locally

Terminal 1:

```cmd
.\.venv\Scripts\python.exe scripts/project.py dev
```

This starts a single local API process at http://127.0.0.1:8000 and the demo
Firestore/Auth/Storage emulators at ports 8180/9199/9299. Use only synthetic data.

Terminal 2, while the emulators remain running:

```cmd
set APP_ENV=local
set DEMO_ENABLED=true
set LLM_MODE=fake
set FIREBASE_PROJECT_ID=demo-selleros-local
set FIRESTORE_EMULATOR_HOST=127.0.0.1:8180
set FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9199
set FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9299
.\.venv\Scripts\python.exe -m api.local_seed
```

The seed prints public emulator-only fixture accounts and object IDs. Frontend
Firebase Auth must connect to the Auth emulator for the demo project. Use the
returned owner's account for catalog creation, edits and settings; staff may read
the catalog and perform permitted order operations, but cannot set catalog prices.

For configured deterministic work, use the same terminal environment:

```cmd
.\.venv\Scripts\python.exe -m api.worker --seller-id demo-bakery --actor-uid demo-owner --watch
```

## Teammate integration

| Owner | Starting points |
|---|---|
| Frontend | openapi.json, Firebase bearer header, seller-scoped paths, Idempotency-Key on writes, expected versions/409 refresh, integer paisa |
| AI receipt extraction | ai_contracts.py, typed extraction with per-field confidence, configured extraction handler |
| AI voice transcription | voice_contracts.py, private PCM WAV intake, typed transcript, configured transcriber |
| AI sales | JobHandler and actor-bound approved services; customer text/transcripts are untrusted data |
| Backend review | BACKEND_HANDOFF.md and evidence/audit/TEAM_READINESS_2026-12-02.md |

API documentation endpoints are deliberately disabled; use the checked-in OpenAPI
snapshot. SSE requires authenticated fetch with a bearer header; never place an
access token in the URL. Keep access logging disabled as in the provided launcher.

Real OCR/ASR/LLM behavior is not part of the fake local default. Missing handlers
leave live jobs pending until configured or expired. Courier and outgoing message
operations are simulated and labeled. Do not present them as live integrations.

Keep production erasure disabled. Cloud permissions, distributed writer drain,
backup/deletion policy, real AI/frontend acceptance and independent review remain
production gates. Do not commit real keys, customer data or local environment files.
