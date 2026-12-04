# SellerOS backend handoff

Update 3 December 2026: opt-in Vertex Gemini receipt/voice gateway, durable attempt
budgets and bounded worker deployment are now implemented locally. See
`api/LIVE_AI.md` and `evidence/tasks/live-ai-worker.md` for current validation and
deployment limits. Older notes below about provider adapters being absent describe
the earlier baseline. Sales-message automation and live channel/courier integration
remain pending; no hosted provider smoke is claimed.

Updated 2 December 2026 (PKT). This is the current implementation record. Original task files and earlier audits describe historical snapshots. The latest audit is in `evidence/audit/BACKEND_THIRD_AUDIT_2026-12-02.md`.

Final sharing validation and the subsequent catalog-creation permission fix are
recorded in `evidence/audit/TEAM_READINESS_2026-12-02.md`. Start team setup with
`api/TEAM_QUICKSTART.md`; the generated OpenAPI remains the route contract.

## Implemented scope

| Area | Backend behavior |
|---|---|
| Identity and tenancy | Revoked-token checks, database owner/staff membership, tenant-scoped transactions, quotas, strict input/error schemas, explicit CORS and minimal health |
| Catalog | Owner-only creation/update/archive, integer prices/floors/costs, ready private photo references, base products and independently stocked variants, parent archive guard |
| Orders and inventory | Catalog-priced confirmation, reservations, cancellation/TTL expiry, immutable cost snapshots, current human dispatch approval and guarded simulated fulfillment |
| Payment trust layer | Deterministic R1-R9 plus independent allocation guards, confirmed merchant records, duplicate reference/SHA/dHash holds, confidence/provenance-aware sender resolution, reconsideration without mark-paid bypass |
| Evidence and graph | Validated normalized private images, durable extraction jobs and typed receipt output, immutable factual graph, bounded owner-triggered canonical backfill without invented historical matches |
| Conversations and jobs | Scoped text/image/voice messages, client deduplication, durable outbox, retries/deadlines, leases/fencing/cancellation, original requester authorization and correlation |
| Voice | Private normalized mono 16-bit 16 kHz PCM WAV uploads up to 30 seconds/one MiB, conversation binding, typed transcription handoff, low-confidence human hold, high-confidence transcript treated as customer text |
| Customers | Versioned profiles, tenant-bound authenticated encryption for display contacts/address/preferences, tenant HMAC phone matching, authorized reads/history |
| Statements and operations | Bounded CSV import, typed SMS proposals requiring human confirmation, neutral localized drafts and human-approved simulated sending |
| Reporting and settings | Bounded metrics, PKT daily cohorts, gross margin/cost unknown handling, stock recommendations, read-only deterministic copilot, owner business/reservation settings |
| Privacy | Recent-owner exports and policy updates, resumable retirement of expired media and deletion of chat, private storage operations outside database transactions, deny-fenced tenant erasure |
| Activity and audit | Sequenced reconnectable SSE with separate capacity, per-user/tenant stream limits, generated request/job correlation and canonical before/after change hashes |
| Runtime | Local composition, configurable worker, explicit production factory/private GCS adapter, pinned dependencies, command runner, CI and non-root container blueprints |

## Integration contracts

`api/openapi.json` contains all 56 implemented paths. Every seller operation requires a Firebase bearer token and current database membership; the privacy receipt flow deliberately authenticates the original recent owner after erasure removes membership. Mutations use Idempotency-Key. Refresh after 409 and retry the same payload/key for ambiguous outcomes.

Order confirmation requires the JSON boolean true; numeric 1 is rejected. Request bodies have one total ten-second admission deadline, including all chunks. Expiry returns the normal error envelope with status 408 and closes the incomplete connection; admission slots are released. This does not replace deployed ingress/header limits or a production load test.

The AI teammate implements bounded provider adapters using `api/ai_contracts.py` and `api/voice_contracts.py`, plus JobHandler for sales. Local composition accepts receipt_extractor and voice_transcriber injections. Production composition must explicitly register the reviewed AI handlers before enabling those features. Absent handlers remain pending work and the worker skips them. Provider timeouts/retries, token budgets, prompts, actual OCR/ASR/LLM accuracy, product-photo recognition and spoken audio generation belong to the AI integration. They have not been implemented or evaluated by the deterministic backend fixtures.

Untrusted extraction never selects seller, actor, role, price totals or payment status. Sender confidence is required when model sender evidence is supplied; legacy/reported sender data cannot resolve a duplicate through R9. Reconciliation still requires confirmed merchant evidence and a conserved allocation. Human actions remain explicit and no public mark-paid shortcut exists.

Image messages bind a ready evidence ID to an order/customer/conversation. Voice messages use type=voice, client_message_id and voice_id after uploading WAV to `/conversations/{cid}/voice`. Content stays private and metadata responses omit the storage path. Browsers producing WebM/Ogg must convert to the documented PCM WAV format or add a separately reviewed decoder.

SSE uses authenticated fetch and numeric Last-Event-ID/after cursors; never place tokens in URLs. Limits per process: eight streams globally, four per tenant, two per user; ordinary requests keep their separate 32-slot pool. Streams close after 30 polls or 100 events and recheck membership.

## Privacy operation details

Customer display fields use Fernet authenticated encryption with seller/customer IDs sealed into the envelope. REFERENCE_HMAC_KEY_HEX and CUSTOMER_DATA_KEY must be supplied through secret management in production and remain stable until a reviewed migration. Tenant offboarding does not delete a shared Firebase identity that may belong to another tenant.

Privacy actions require authentication within five minutes, current owner membership for initiation, and strict boolean confirmation for erasure. Production erasure defaults off until PRIVACY_ERASURE_ENABLED is explicitly enabled under the approved operating policy. The workflow fences new business work, waits 15 seconds for in-flight operations, deletes private objects and known document/subcollection batches, then resweeps objects. The original requester can advance/query the minimal HMAC receipt after membership deletion. Unknown collections fail closed for operator review. Retention and erasure steps are resumable after interruption; do not create replacement keys to bypass a pending plan.

Firestore erasure enumerates missing parents as well as existing documents, checks message descendants before deleting them, and removes tenant-root profile fields. Unknown deeper collections block completion for operator review. The deny fence and minimal HMAC receipt survive removal of the root document.

Default retention selects evidence/voice older than 30 days and chat older than 90 days. Catalog photos, current active payment evidence and live jobs are protected. Each plan handles at most 20 records. Media candidate sets are bounded at 100, conversation scans at 100; larger/overflow scopes fail closed and need a reviewed indexed/scoped maintenance path. Financial/audit records remain for the approved retention policy; automatic audit truncation and provider backup expiry are not certified by this workflow. Tenant erasure removes derived graphs, queued work and idempotency records, retaining only a deny fence and minimal requester-HMAC receipt. Legal retention, consent, backup expiry and cloud erasure/restore drills remain release responsibilities.

Media retention overwrites the image/audio content with a zero-byte object before removing metadata. This opaque marker prevents a delayed create-only upload from recreating private bytes after retention finishes, including if its process crashes before finalization. It contains no image/audio payload and survives until tenant offboarding removes the objects. Cloud object-version/soft-delete/backup policy still requires deployment verification; replacing live content does not certify removal of historical provider copies.

Routine retention's marker protection does not certify full-tenant offboarding against arbitrarily suspended/distributed writers after its drain window. Keep production erasure disabled until writer quiescence, object policy and the end-to-end erasure/restore drill are verified for the deployed environment.

Firebase Storage Emulator 15.37.0 did not enforce GCS create-only generation preconditions in the tested upload path. Its adapter explicitly checks existing content and serializes writes across app instances in one local API process. Run the supported local API with one process; distributed emulator writers require shared coordination. The cloud adapter retains server-side GCS preconditions and is not covered by that local lock.

## Validation and release boundary

Run `scripts/project.py test` for unit/API plus real Auth/Firestore/Storage emulator tests; `lint` for Ruff/format/strict mypy; `security` for source checks and Gitleaks tree/history; `dependency-audit`, `reliability`, `e2e-golden` and `eval` for the other gates. Detailed results and exact source hashes are in the re-audit report. No tests are skipped to hide missing adapters.

Reports and matching deliberately fail above bounded data scopes rather than return incomplete totals. Matching is exact in integer paisa; the configurable tolerance is time. dHash is advisory, not a guarantee of tamper/crop detection. Daily cohorts use confirmation date in PKT; gross margin excludes fees, shipping, tax and refunds. At most ten active jobs per tenant; waiting-human jobs retain capacity until canceled.

The worker skips unconfigured handlers while their jobs remain live, but still expires overdue queued/running work to release capacity. Transient storage_unavailable errors use the existing three-attempt/deadline retry budget; integrity and configuration errors remain failures. Order audit hashes are taken after conversation graph links have also been staged.

The backend implementation is ready for teammate integration within this documented scope. This does not certify the entire PRD or production launch: real AI/provider/courier/channel integration, frontend acceptance, deployed IAM/signer verification, indexed high-volume capacity, container and remote CI execution, backup/restore/rollback drills and independent review remain outstanding. No commit, push, real-user data processing, cloud provisioning or deployment was performed.
