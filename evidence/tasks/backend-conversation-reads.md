# Conversation/history reads and public job status — 2026-12-01

Scope: entire-backend assignment, read APIs needed by the frontend conversation
view and async job UX. Baseline developer validation: 252 unit/API tests and 34
emulator integration cases passed, script exit 0.

Tests first: seven read service cases initially failed because those methods were
missing. Added service/repository methods and ordered bounded queries, then all
seven passed. Added an eighth case checking a running job's public projection
contains no lease/worker/requester/customer data and performs no audit mutation.
Ten HTTP cases cover page/status contracts, auth/tenant denial and safe errors.
Two memory/Firestore parity cases cover cursor ordering/scope. One real Auth
integration case exercises staff reads and outsider denial on every new route.

Changed: repository conversation/message listing, bounded sequence-after query
support, message-service parent/cursor/sequence checks, typed response schemas,
four GET operations, explicit whitelisted job projection and regenerated OpenAPI
(14 paths). No new dependencies, storage writes, indexes or job lifecycle changes.
Messages already have a single-field sequence index in Firestore's default
indexing; the new query orders that field plus document name.

DECISION: conversation list sorts by opaque ID; messages sort by immutable sequence
and use a scoped message ID as public cursor. Cursor lookup is only within the
selected conversation. Live appends are allowed; no whole-history scan or frozen
export promised. Existing stored conversations stay readable if intake is paused.
The public job status route exposes no operational lease or actor fields.

Review: membership, parent, cursor and page read in one transaction; malformed,
foreign or missing cursor returns safe 422; corrupt sequence/context returns 503.
Query size stays <=100 and the existing transaction read budget still applies.
Reads do not start workers, infer payment verification or change business state.
HTTP reads consume the existing user/tenant quota, as intended.

Validation: selected regression passed 211 tests, four original TestClient cases
deselected and seven HTTP modules excluded due to the known session event-loop
limitation. One new memory integration case passed. Ruff lint/format and strict
mypy pass (68 source files). Full suites collect 270 unit/API and 37 integration
cases. The new HTTP cases, Firestore ordered history and real Auth read case still
require developer-terminal execution. No test-file skips or gate weakening added.

No cloud/deploy/credentials, real customer data, outgoing message/model call,
commit/push/merge, task-status or protected-specification changes. No full project
verification or production-readiness claim. See api/CONVERSATION_READS.md.

Developer validation found a real integration defect: 270 unit/API tests passed
in 6.13s, but emulator suite had 35 passes and two failures in 53.97s. Nested
message queries sent a slash-joined collection ID; the resulting InvalidArgument
also caused the authenticated history read to return 503. This iteration is not
fully verified. Fix and regression evidence: backend-firestore-nested-query-fix.md.
