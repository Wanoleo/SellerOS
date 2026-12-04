# Durable synthetic text message ingestion — 2026-12-01

Scope: complete backend assignment; planned messages POST contract and durable
channel-to-AI handoff. Runtime sales reasoning belongs to the AI teammate. Baseline
developer verification: 230 unit/API and 29 emulator tests passed, exit 0.

Tests first: initial module collection failed because MessageService did not exist.
After implementation nine initial cases passed; the missing-handler test expected
waiting_human but the existing JobService intentionally records FAILED for missing
handlers. Corrected the test to its established safe failure policy; no production
lifecycle or gate was weakened. Added immutable storage, corrupt locator and
customer-context isolation cases; new HTTP and emulator parity/auth cases follow.

Changed: immutable Conversation/Message/MessageRef dataclasses and strict codecs,
both repository implementations, tenant-scoped nested message storage and opaque
locator index, transactional MessageService, generic fixed-kind job staging shared
with investigation jobs, SALES_MESSAGE job kind, authenticated planned POST route,
app composition, synthetic seed conversation and OpenAPI snapshot (11 paths).
No new dependency or raw LLM call.

DECISION: text-only, simulated channels only, explicit demo flag, 4000-character/
16000-byte cap, immutable customer role, server-selected job kind. Client message
ID deduplicates per tenant/conversation across request keys and members; changed
content conflicts. IDs/references are server-derived. Existing-message replay also
requires a consistent persisted job and locator; corrupt context fails closed.

Review: membership/conversation/message/job/capacity read in the same transaction;
job, content, locator, conversation sequence, audit and replay commit atomically.
Nested Firestore collection paths constructed only from validated identifiers;
confirmed installed SDK creates the intended sellers/{sid}/conversations/{cid}/
messages/{mid} reference without network I/O or default credential discovery.
Audit/log/job metadata has no message text. Prompt-like content is stored as data
and causes no order/payment/allocation. Loader rejects cross-tenant and swapped
job context. Queue-full rollback preserves sequence and audit.

Local validation: selected regression passed 203 tests, four original TestClient
cases deselected and six HTTP modules excluded due to the known session event-loop
limitation. Two new memory integration parity cases passed. Ruff lint/format and
strict mypy pass (65 source files). New actual Firebase Auth/message and Firestore
cases still require developer-terminal execution. Final collection/checks below.
No skips added to test files; no full project.py gate or release claim.

Limitations: no real messaging adapter, attachments, AI sales handler, automatic
worker transport, conversation/history UI API, reply delivery, per-conversation
worker sequencing or real-user retention policy. Missing handler safely fails its
job. Existing deterministic commerce, payment, approval and execution fence guards
remain required. See api/MESSAGE_INTEGRATION.md for teammate wiring and boundaries.

No cloud resources/deployment, real credentials/customer data, outgoing messages,
commits/pushes/merges, task status edits or protected specification changes.

Final collection: 252 unit/API cases and 34 integration cases. All 13 message unit
cases and two memory integration cases pass after storage-consistency review;
Ruff lint/format and strict mypy pass (65 source files). Nine new TestClient
cases, two Firestore parity cases and one real Auth/message case remain pending
developer execution. Terminal-job recovery and re-enqueue remain explicitly absent.

Developer-terminal confirmation: 252 unit/API tests passed in 5.14s; 34 emulator
integration cases passed in 35.02s, script exit 0. Includes real Auth/text ingestion,
Firestore nested message writes, queue backpressure and concurrent deduplication.
The existing deprecation warning remains; these results precede read API changes.
