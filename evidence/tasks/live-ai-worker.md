# Live AI and worker preparation - 3 December 2026 PKT

## Authorized scope

Continue the backend integration after the user restored project billing. Leave
`mobile/` untouched. No UI changes were made in this iteration. No commits/pushes.

## Implemented

- `api/llm/gateway.py`: Vertex REST transport using service-account credentials,
  fixed prompts and schemas, endpoint/model allowlists, bounded HTTP and output,
  deterministic rupee parsing, typed receipt/voice adapters, safe error classes,
  and no tools or automatic provider retries. Gemini 3.5 Flash-Lite is the explicit
  default after checking the current model lifecycle; 2.5 Flash is retired.
- Durable per-tenant UTC-day and per-job attempt budgets are reserved before model
  calls, with current membership and lease fencing checked in the transaction.
  Every attempted call is audited using opaque IDs; raw input/output is not logged.
- Unreadable/incomplete/invalid/budget-exhausted extraction becomes waiting-human.
  Low-confidence valid extraction remains advisory. Model output cannot supply
  payment status, choose a tenant, create an approval, or bypass the ledger.
- Production registers receipt/voice handlers only when `AI_ENABLED=true` and
  `LLM_MODE=live`. Default API instances do not call a provider. Provider sessions
  participate in resource cleanup. Setuptools packaging includes `api.llm`.
- A bound voice job can persist its transcript through a dedicated internal
  `source_voice` binding while ordinary simulator intake remains disabled. Public
  request schemas do not expose this binding. It is checked against the fenced
  job, source message and conversation in the mutation transaction.
- `api.worker` requires an explicit production tenant/member identity. Bounded
  drain mode processes follow-on investigation jobs and briefly waits for retry
  backoff. Unsupported pending tasks do not starve supported work.
- `scripts/deploy-live-worker.ps1`: operator-run preflight, billing/membership and
  existing-secret-reference checks, verification, immutable backend build, worker
  job/schedule, API update and health check. It preserves non-secret JSON settings
  using an env file to avoid Windows argument-quote corruption. Rollback image
  references are saved before deploying. Web publishing is opt-in with `-DeployWeb`.
- Clearly labeled synthetic receipt/CSV fixtures are in `api/tests/fixtures/`.
  They use reference `SYNTHLIVE20261203A001`, Rs 1,500 and an explicit +05:00 timezone.
  They are not real payment evidence.

## Validation

- Ruff, format and strict mypy: passed.
- Backend unit/API suite: **468 passed** (441 before this iteration).
- Existing Auth/Firestore/Storage emulator suite: **78 passed**.
- New AI budget persistence integration: **2 passed**, against memory and Firestore
  emulator, with a fake provider. Total emulator/integration cases exercised: 80.
- Receipt gateway tests cover matching/missing merchant rows, unreadable input,
  malformed/adversarial output, strict types, exact paisa conversion, current
  fences, durable budgets shared by restarted gateways, provider errors and the
  independent human-dispatch guard. Voice tests retain simulator gates and test
  internal job-bound transcript admission after simulator intake is disabled.
- Backend synthetic golden flow passed twice. Rule/ledger evaluation **60/60**,
  zero incorrect verifications. These are not live model accuracy measurements.
- Offline backend checks and Gitleaks tree/history: no findings.
- Deployment PowerShell parsed without syntax errors. Cloud commands were checked
  against official job/scheduler documentation but could not be executed here.
- Standard isolated Python wheel build passed; archive inspection checks the new
  gateway package. An initial no-build-isolation attempt lacked local setuptools;
  the standard isolated build resolved that environment-only issue.

## Actual deployment boundary

The read-only CLI checks were blocked by Windows access restrictions on the
existing gcloud config/credential directory, before cloud inspection succeeded.
No credential database was copied, no alternate identity was created, and no
cloud build/deployment/resource/IAM/schedule changes were performed in this session.
The operator must execute the concrete script from their signed-in SDK Shell.

The script enables Vertex/Scheduler APIs, grants the runtime AI-user role, creates
a job-only trigger identity, and starts a one-minute worker schedule. Recurring
job executions cost resources even when idle; pause the schedule after testing.
30 model attempts/day is an application call limit, not a dollar spending cap.
The event credit balance/expiry and product eligibility remain operator checks.

Hosted model access, OCR/ASR accuracy, request latency, IAM propagation, the
scheduled drain, and the real browser receipt/merchant flow remain unverified.
Production simulated dispatch/delivery and message intake/sending remain disabled
by `DEMO_ENABLED=false`; no real channels/couriers were added. Sales-message
automation and native browser voice recording remain separate work. This is not
a claim that the full PRD or production release is complete.

Operator instructions and exact limitations: `api/LIVE_AI.md`.
