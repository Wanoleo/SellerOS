# SellerOS backend

Python 3.14, FastAPI, Firebase Auth, Firestore and private object storage. The backend implements the seller API and deterministic payment/stock rules. Opt-in Gemini receipt/voice adapters and the scheduled worker deployment are documented in [LIVE_AI.md](LIVE_AI.md); hosted provider verification is still pending.

Read [BACKEND_HANDOFF.md](BACKEND_HANDOFF.md) for current scope, contracts, limits and release requirements. Earlier iteration counts and pending-feature notes in task evidence are historical.

## Setup and validation

From the repository root in a Python 3.14 virtual environment, with Java 21 and Firebase CLI 15.37.0 installed:

```cmd
.\.venv\Scripts\python.exe scripts/project.py setup
.\.venv\Scripts\python.exe scripts/project.py lint
.\.venv\Scripts\python.exe scripts/project.py test
.\.venv\Scripts\python.exe scripts/project.py e2e-golden
.\.venv\Scripts\python.exe scripts/project.py eval
.\.venv\Scripts\python.exe scripts/project.py reliability
.\.venv\Scripts\python.exe scripts/project.py security
.\.venv\Scripts\python.exe scripts/project.py dependency-audit
```

The security command requires Gitleaks 8.24.3 on PATH or at `.local/tools/gitleaks/gitleaks.exe`. It scans the working tree and Git history. Its negative-fixture test verifies detection and output redaction. The constraints file pins the reviewed environment; no real credentials belong in the repository.

## Run the synthetic local backend

```cmd
.\.venv\Scripts\python.exe scripts/project.py dev
```

This explicitly composes the loopback Auth, Firestore and Storage emulators using a demo project. Keep Uvicorn access logging disabled to avoid logging sensitive query strings. `api.app:create_app` alone provides minimal health and fails closed for unconfigured services.

The complete implemented API snapshot is [openapi.json](openapi.json). All tenant operations require bearer authentication and database membership. Writes require Idempotency-Key and version checks where specified. Prices and totals use integer paisa. Courier booking and outgoing customer messages are simulated and labeled.

Production composition is explicit through `api.production:create_production_app`; the worker supports `--environment production`. These are prepared deployment paths, not evidence of a deployed or production-certified system. See the handoff before connecting credentials or real users.
