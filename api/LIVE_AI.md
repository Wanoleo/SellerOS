# Live receipt and voice gateway

The production composition can now register Gemini receipt extraction and voice
transcription through `api/llm/gateway.py`. This code has offline regression
coverage; it is not evidence of a deployed or paid-provider smoke test.

## Configuration and boundaries

- `AI_ENABLED=false` by default. Set it to `true` only in the worker environment.
- `LLM_MODE=live` remains required for production. It alone does not enable AI.
- `AI_MODEL=gemini-3.5-flash-lite`, `AI_LOCATION=global`, `AI_DAILY_CALLS=30`.
  Supported alternative: `gemini-3.8-flash`; supported locations: `global` and
  `asia-south1`. Availability and event credit eligibility need hosted verification.
- Authentication uses the runtime service account and Vertex AI API; no model API
  key is read, printed, or stored. The runtime account needs `roles/aiplatform.user`.
- All calls require a live job fence and current requested-user membership. Only
  the server chooses the task, schema, prompt and Google endpoint. There are no
  model tools, arbitrary URLs, automatic continuation or hidden provider retries.
- Before a call, a Firestore transaction reserves a per-seller UTC-day attempt and
  a per-job attempt and appends an opaque audit event. Invalid results and failed
  provider calls still spend that attempt. The configurable daily maximum is 100;
  the deployment uses 30. This bounds calls, not total Google Cloud charges.
- Output is capped at 1,024 tokens; the HTTP envelope is bounded to 256 KiB and
  parsed model text to 16 KiB. Requests have bounded connect/read/overall-request
  timeouts and a streaming elapsed-time check. Worker fencing rejects late writes.
- 429/transient server and transport failures use the existing three-start job
  retry/deadline budget. Invalid, blocked, truncated, unreadable or incomplete
  extraction requires human review. Provider configuration errors fail closed.
- The model copies an observed rupee string; deterministic code converts it to
  integer paisa. Missing timezone/reference/amount is never invented. Matching,
  duplicate detection, conserved allocations and human dispatch approval are
  unchanged. An unrelated dashboard image cannot establish a verified payment.
- Voice is normalized PCM WAV and produces only untrusted customer text. Long
  number sequences are additionally redacted before persistence. Native browser
  recording/conversion remains separate work. No real channel is connected.

Only synthetic or explicitly consented test receipts/audio should be used for the
hosted smoke. Global model processing and private source content require privacy
review before real-user release. Prompt instructions are not a PII redaction or
image-fraud certification.

## Deploy from the operator's SDK Shell

From **Windows Command Prompt / Google Cloud SDK Shell**:

```cmd
cd /d D:\SellerOS
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\deploy-live-worker.ps1
```

The script checks the reviewed billing link and required Firestore index readiness, reads the existing deployment's
non-secret settings and secret references, discovers a unique owner membership
for seller `selleros-demo`, runs backend verification, builds an immutable image,
sets up a Cloud Run job plus a one-minute Cloud Scheduler trigger, executes the
worker once, and updates the API image. It does not fetch Secret Manager values.
If ownership is ambiguous, supply `-ActorUid YOUR_EXISTING_FIREBASE_UID`. Use
`-SellerId` only for an existing authorized tenant. Keep access tokens out of chat.

The worker uses the existing service account; a separate trigger account receives
only the job's invoker role. OAuth authenticates Scheduler's Google API request.
The job has one task, no infrastructure retries, 512 MiB, one CPU, and a 90-second
task timeout. It drains one eligible job at a time for up to 45 seconds between
jobs, with a short quiet period for internal retry backoff. Overlapping executions
still depend on transactional leases/fences; only the tenant supplied at deploy
time is polled. Unconfigured task kinds cannot starve supported work.

Recurring Scheduler/Cloud Run job executions consume resources even when idle.
Pause after testing, particularly because this event credit is short-lived:

```cmd
gcloud scheduler jobs pause selleros-worker-tick --location=asia-south1 --project=calcium-petal-480717-v4
```

Use `resume` in the same command when another test session begins. The credit
expiry must be checked in Billing; no dollar-based spending cap is claimed here.

The script saves image/build rollback references in ignored
`.local/live-worker-deployment.json`. Reuse `-BuildId BUILD_ID` after a later setup
failure to avoid rebuilding unnecessarily. To roll back, pause the Scheduler,
then update `selleros-api` to the saved `previousImage` digest. Existing data and
service configuration are preserved. IAM grants and created resources are not
automatically undone by image rollback.

If worker logs contain only `database_unavailable`, the root cause is not yet
identified. The repository maps several Firestore failures to that safe code.
Check deployed indexes first; local Firestore emulators do not enforce composite
indexes. The deployment script now stops before building or starting the worker
when any index in `api/firestore.indexes.json` is missing or not `READY`.

```cmd
gcloud firestore indexes composite list --database="(default)" --project=calcium-petal-480717-v4 --format=json
firebase deploy --only firestore:indexes --config api/firebase.json --project calcium-petal-480717-v4
```

Keep unrelated indexes if the Firebase CLI offers to delete them. Wait for the
index builds to finish before retrying the deployment with its saved `-BuildId`.
If all required indexes are ready and the same error persists, investigate
runtime service-account Firestore access and database availability rather than
repeatedly rebuilding the same image. The index preflight can be checked offline
with `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-firestore-index-preflight.ps1`.

Web publishing is opt-in with `-DeployWeb`: this also publishes the locally saved
UI pass and audited browser fixes after web verification. Default deployment
changes backend and worker only. `mobile/` remains untouched.

## Hosted acceptance still required

Flagged extractions can now be reviewed through the owner-only confirm/correct
workflow in [CLAIM_REVIEW.md](CLAIM_REVIEW.md). It preserves the extraction and
creates an audited human claim for normal matching; it never directly verifies
payment or approves dispatch. Deploy API/worker and web together for this feature.

Human-review tasks now expose safe reason codes: `ai_response_parts`,
`ai_response_incomplete`, `ai_response_malformed`, `ai_response_size`,
`ai_budget_exhausted`, `receipt_fields_missing`, `receipt_fields_invalid`,
and `voice_fields_invalid`. These contain no raw provider output or receipt data.
The response parser accepts optional text-part `thoughtSignature` and
`thought: false` metadata; it still rejects thoughts, tools, and unknown fields.
This Python change needs a new build; do not reuse an earlier `-BuildId` for it.
Previously waiting tasks need a fresh submission to test the new image.

1. Confirm the event credit balance/expiry and model access.
2. Create a synthetic prepaid order and upload/confirm its matching synthetic
   merchant CSV. Upload a receipt with an explicit timezone and queue extraction.
3. Refresh Tasks and the order within the worker's one-minute schedule. Verify
   receipt extraction creates a claim, deterministic investigation commits the
   allocation, and only a separate human action approves dispatch.
4. Repeat without a merchant row and with an unrelated dashboard image: neither
   may produce verification. A missing timestamp/timezone should require review.
5. Verify API health, audit trail, tenant denial and shutdown/rollback behavior.

Production `DEMO_ENABLED` remains false. Simulated dispatch/delivery, simulator
intake and outgoing message sending therefore remain disabled in this production
configuration; local synthetic demo mode still exercises them. This deployment
does not enable real couriers or WhatsApp. Sales-message automation is now
implemented behind the separately scoped chat simulator switch; see
[SALES_AGENT.md](SALES_AGENT.md) for deployment, acceptance and limits. Live
sales-model extraction remains unverified until the operator smoke test. The
full agentic PRD is not certified complete by this work.

## Provider references checked 3 December 2026

- [Model lifecycle](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/model-versions)
- [Gemini 3.5 Flash-Lite](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/gemini/3-5-flash-lite)
- [Structured output](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/capabilities/control-generated-output)
- [Scheduled Cloud Run jobs](https://docs.cloud.google.com/run/docs/execute/jobs-on-schedule)

Older 2.5 Flash identifiers are retired in the current Vertex model lifecycle;
the new gateway deliberately uses an explicit supported allowlist instead.
