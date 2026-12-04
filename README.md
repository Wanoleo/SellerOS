# SellerOS

Trust-first commerce for small and home-based sellers in Pakistan: multilingual
conversations, inventory, receipt investigation, human-approved fulfillment and
read-only business reports. This is a local prototype, not a production-certified
release. Customer receipts are observations, never merchant payment records.
Verification requires deterministic matching and committed allocation; dispatch
also requires independent human approval. Gemini extracts/explains; code decides.

## Architecture

React/Vite web and Expo native clients use a seller-scoped FastAPI API. Services
enforce roles, transactional stock/ledger, version checks and append-only auditing.
Bounded durable jobs call Gemini adapters. Firestore stores tenant records; private
Storage holds evidence/audio. Tests use memory repositories, fakes and emulators.
Copilot has a bounded, audited read-only Vertex function-call flow; its final
answers and numbers come from code. Sales/receipt observations use fixed
allowlisted Gemini function calls, then deterministic handlers decide outcomes.
Activity explanations are fixed bilingual descriptions of recorded actions. The
optional WhatsApp sandbox adapter is default off and not wired to public intake
or the durable production outbox; no real channel is connected.

## Local setup

Use Python 3.14, Node 24, Java 21 and Firebase CLI 15.37.0. From PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe scripts/project.py setup
npm.cmd ci --prefix web
npm.cmd ci --prefix mobile
.\.venv\Scripts\python.exe scripts/project.py dev
```

Installation requires network. Read `.env.example` and `docs/ENVIRONMENT.md` for
configuration; never put real credentials/customer data in fixtures or source.
Automated tests need no real model credentials. The dev command starts the API
with emulators. Start clients separately:

```powershell
npm.cmd run dev --prefix web
npm.cmd run start --prefix mobile
```

Preview mode is separate synthetic client data; it does not prove the API is
connected or seeded. Current Windows localhost/emulator startup and client-test
blockers are recorded in `evidence/handoff/CURRENT_WORK.md`. These instructions
are not a claim that a fresh clone, current APK or full release passed.

## Synthetic backend demonstration and checks

```powershell
.\.venv\Scripts\python.exe scripts/project.py e2e-golden
.\.venv\Scripts\python.exe scripts/seed_demo.py --scenario all
.\.venv\Scripts\python.exe scripts/project.py eval
.\.venv\Scripts\python.exe scripts/project.py verify
.\.venv\Scripts\python.exe scripts/project.py test
.\.venv\Scripts\python.exe scripts/project.py reliability
npm.cmd run verify --prefix web
npm.cmd run verify --prefix mobile
```

Golden runs a fresh in-memory backend fixture twice: duplicate holds, unique
merchant evidence, bounded allocations and guarded simulated dispatch. It does
not run sales/vision models, UI or deployed Firestore, and never resets seller data.
See `docs/DEMO_SCRIPT.md` for the talk track and fallback limits.

Evaluation writes `evidence/BACKEND_EVAL_RESULTS.json` and `evidence/EVAL_RESULTS.md`
with reconciliation accuracy, observed duplicate precision/recall and incorrect
verification counts. Actual AI extraction remains unmeasured until authorized
synthetic outputs are scored; see `eval/README.md` and `AI_EXTRACTION_RESULTS.json`.

`verify` covers backend lint/types/unit/security; clients are separate. `test`
adds emulator integration. Reliability repeats selected concurrency/lease cases
twenty times, not sustained HTTP load. Missing or interrupted checks are not passes.

## Real versus simulated

- Implemented: guarded deterministic services, encryption, API, Firebase/Gemini
  adapters and client source; implementation is separate from release acceptance.
- Simulated: customer channel, outbound drafts, courier booking/tracking.
  WhatsApp, Instagram, bank/wallet and real couriers are not connected.
- Preview: synthetic client data, not payment evidence or a live connection.

`docs/SIMULATIONS.md` details boundaries. Privacy and release requirements are in
`docs/PRIVACY.md` and `docs/RELEASE.md`. Current gaps are tracked in
`evidence/audit/PRD_RECHECK_2026-12-04.md`.

## Same-computer continuation

Run `.\.venv\Scripts\python.exe scripts/account_handoff.py` before switching
accounts; paste `.local/handoff/PASTE_IN_NEW_ACCOUNT.txt` in the next account.
Preserve the whole worktree: much source is untracked. A checkpoint records context,
not a backup or test pass. Account switching is manual. Original onboarding text
is preserved in `docs/SPEC_PACK_README.md`.

## Latest implementation entry points

Connected web/native Settings now include owner identity confirmation, private
paged export, gated resumable erasure, staff UID grants/revocations and an additive
synthetic demo workbench. The workbench creates its own synthetic product/records/
chats, then uses actual configured workers for quotes, explicit confirmation and
receipt extraction. It does not verify a payment or approve dispatch by itself.
No current connected acceptance or live-model accuracy is implied. The older seed
CLI still uses isolated memory and does not populate the app.

Read docs/FINAL_LOCAL_RUN.md for exact operator commands, new connected browser
acceptance, and the explicit live benchmark/read-load entry points. New CI source
adds client/browser/security/SBOM/artifact checks, but no workflow/deployment was
executed here. Full four-agent orchestration, provider callback/tolerance policy,
AA/device/model/independent/release evidence remain incomplete. Latest source and
named results: evidence/tasks/deadline-implementation.md. Preserve this worktree.
