# Payment ledger iteration — 2026-12-01

Developer confirmed previous code: 103 unit/API tests passed in 2.40s; seven real
emulator integration tests passed in 4.55s. Exit 0, normal emulator teardown.

Implemented immutable typed payment claims, shared reference/evidence lock docs,
transactional claim registration/approval invalidation and payment allocation.
Backend-only PaymentService requires an injected deterministic reconciler; no
default implementation, Gemini invocation, raw status tool or new HTTP route.
Interface and outstanding work: api/PAYMENT_INTEGRATION.md.

Tests first: api/tests/test_payments.py. Hard guards independently reject missing
confirmed merchant records, amount/sender mismatches, time/advisory holds, stale
evidence, duplicate files/references and double allocation even if a naive scripted
reconciler proposes verification. Row version + reference/evidence lock reads and
writes serialize concurrency. Allocation/order/claim/audit/idempotency commit together.
New evidence invalidates approvals before another investigation can dispatch.

R9 seam: explicit deterministic R9 plus exactly one sender-last4 match may verify
an unallocated row. Losers remain held, and consistent loser rechecks preserve the
winner. No existing allocation is transferred or deleted.

DECISION: initial receipt/statement hard time bound is positive and at most 24h,
configurable server-side. Complete policy and order-relative time validation remain
with the reviewed deterministic reconciler. Tests use explicit synthetic UTC times.

SPEC-QUESTION: automatic R9 resolution when money was already allocated to a
different unshipped order requires an approved reversal/ledger policy. Until then
the service fails closed and keeps disputes held. Do not silently move funds.

No feature-completion, whole-Trust-Layer or release-readiness claim. Artifact
provenance, real R1-R9 matcher, name/phone and perceptual-hash checks, outbox/jobs,
findings/graph, incident workflow, agent integration and complete gates are pending.
Claims are only accepted through trusted ingestion adapters after provenance
validation; no unvalidated public ingestion endpoint was created.

Review fixes caught by checks: test helper import/type annotations were corrected;
generated duplicate sequences and concurrency/failure tests pass. SDK-backed
emulator scenarios for ledger parity, claim/verification race and sender resolution
were added but still require developer-terminal execution after these changes.
No commits, pushes, task-status edits, deployment or real credentials used.

Final executed validation for this iteration:
- 26 payment tests passed, including Hypothesis-generated duplicate sequences.
- 110 selected tests passed; four HTTP tests deselected and HTTP contract module
  not selected because of the previously diagnosed agent event-loop limitation.
- Shared memory integration scenarios: 3 passed, 8 deselected.
- Ruff lint/format passed; strict mypy passed (33 source files).
- 129 unit/API tests and 11 integration cases collect successfully.
- Updated HTTP regression and the 8 actual emulator cases remain unexecuted here;
  user-terminal runs are required before this code state is called verified.
