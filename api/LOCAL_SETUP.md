# Run the configured local backend

This factory is for synthetic development data with loopback demo emulators. It
uses anonymous emulator credentials and a public synthetic reference key. Firebase
membership remains authoritative for roles; token/custom-role fields do not grant
permissions. The default reconciler is unavailable until the AI teammate's reviewed
deterministic implementation is injected. Product/order/CSV APIs can be developed
independently. `/health` is liveness only, not an emulator readiness check.

## Terminal 1 — start emulators (Command Prompt)

From `D:\SellerOS`, keep this command running:

```cmd
firebase.cmd --config api/firebase.json emulators:start --project demo-selleros-local --only firestore,auth,storage
```

## Terminal 2 — configure and seed (Command Prompt)

```cmd
cd /d D:\SellerOS
set APP_ENV=local
set DEMO_ENABLED=true
set LLM_MODE=fake
set FIREBASE_PROJECT_ID=demo-selleros-local
set FIRESTORE_EMULATOR_HOST=127.0.0.1:8180
set FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9199
set FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9299
.\.venv\Scripts\python.exe -m api.local_seed
```

The seed prints the synthetic login details and IDs. Seller: `demo-bakery`. Owner
email: `owner@selleros.example.invalid`; staff: `staff@selleros.example.invalid`.
Both use the public fixture password `synthetic-emulator-only-password` on a fresh
emulator. The seed refuses to overwrite different accounts/roles and uses domain
idempotency to preserve existing product/order work and stock reservations. It
does not reset an existing fixture user's changed password or disabled flag.

The starter order is prepaid and awaiting payment; no payment is fabricated.
Fixtures and emulator-only keys must not be reused for real merchant/customer data.

## Terminal 2 — start the API

After the seed, in the same configured terminal:

```cmd
.\.venv\Scripts\python.exe -m uvicorn api.bootstrap:create_emulator_app --factory --host 127.0.0.1 --port 8000 --no-proxy-headers --no-access-log
```

The factory validates APP_ENV, demo/fake mode, a demo-prefixed project and explicit
matching loopback Auth/Firestore endpoints. It does not load a service-account file
or discover cloud credentials. Emulator-mode API requests from non-loopback clients
are rejected, and changing the Auth endpoint after startup stops verification.
Production refuses actual emulator environment variables even if settings fields
try to override them with null. SDK/client resources close on application shutdown.

## Frontend connection

- API base: `http://127.0.0.1:8000`.
- Auth emulator: `http://127.0.0.1:9199`; project `demo-selleros-local`.
- Configure the frontend Firebase Auth SDK to connect to the emulator before sign-in.
- Sign in with the synthetic owner/staff account, then send its ID token in the
  `Authorization: Bearer ...` header for every tenant API request.
- Use seller ID `demo-bakery` for these fixtures. Direct Firestore/Storage client
  access remains denied; use the API for application data.
- Allowed origin defaults to `http://localhost:5173`. Other local frontend origins
  must be explicitly supplied using ALLOWED_ORIGINS as a JSON list.

Auth emulator details: [official Firebase guide](https://firebase.google.com/docs/emulator-suite/connect_auth).
The demo project's ID must agree across frontend, Admin SDK and Firebase CLI.

## Validation

```cmd
.\.venv\Scripts\python.exe -m pytest api/tests -q
firebase.cmd --config api/firebase.json emulators:exec --project demo-selleros-local --only firestore,auth,storage ".venv\Scripts\python.exe -m pytest api/integration -q"
```

Stop Terminal 1's already-running emulators before emulators:exec starts its own
isolated suite. Existing demo work is ephemeral unless an explicitly reviewed
export/import workflow is used. Do not silently reset or delete development data.

Developer-terminal validation covers emulator tokens, membership/role checks,
disabled users, seeding, quotas and expiry. Actual evidence storage, token/session
UX, real deployment composition and release checks remain pending. No hidden
worker daemon or full AI runtime is started.

Seeding also returns conversation_id (demo-conversation). With an emulator ID token,
the frontend can POST a text message to the planned conversations/{cid}/messages
route; see MESSAGE_INTEGRATION.md. This is simulated intake and durable queueing,
not a real WhatsApp connection or a completed AI response flow. The new ingestion
HTTP/Firestore/Auth cases still require terminal verification.
