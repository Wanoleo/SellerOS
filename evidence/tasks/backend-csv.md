# CSV statement import iteration — 2026-12-01

Previous-step validation supplied by developer: full baseline 75 tests passed;
Java 21.0.13.1 and Firebase CLI 15.37.0 installed. The real emulator suite passed
all five prior integration cases in 6.66 seconds (exit 0). SIGINT was normal
emulator teardown, not a failing test. These results precede the CSV changes.

Implemented:
- Bounded deterministic CSV parser (256 KiB, 100 records, at most 32 columns).
- Common header aliases, UTF-8/BOM handling, exact integer paisa conversion,
  Urdu decimal digits, strict positive PKR credits, timezone-aware ISO times.
- Safe record-number/error-code output; no raw rejected values returned or logged.
- Tenant-keyed HMAC reference IDs; no raw transaction references persisted.
- Immutable confirmed CSV statement rows/import metadata, duplicate detection,
  conflict rollback and same-key replay. Versions and strict storage codecs.
- UnitOfWork persistence support in memory and Firestore.
- POST /sellers/{sid}/statements/import with source=csv and csv_text JSON fields,
  strict input, Bearer membership check, idempotency and typed result.
- Synthetic concurrency, rollback, bad-input, codec, HTTP and emulator parity tests.

DECISION: CSV records are merchant-provided credits. If a direction column exists,
only explicit credit/cr/received/in values are accepted. Other records return row
errors. Missing timezone is rejected rather than guessed. Unknown columns are
discarded; full account numbers and raw statement content are never persisted.

DECISION: body uses JSON {source: csv, csv_text: ...}. This is a draft concrete
shape within the planned import route, requiring team contract review before
frontend integration. SMS is explicitly rejected until its confirmation flow exists.

DECISION: statement row ID equals HMAC(seller ID + normalized reference). A stable
server-only key (at least 32 bytes) must be explicitly injected. Missing key fails
503; no default key or production secret is created. Key rotation requires a
reviewed migration to preserve deduplication. AI receipt matching must use the same
normalization/digest helper through a trusted backend service, not model arguments.

Tests first in api/tests/test_statements.py. Current executed checks:
- 84 selected tests passed, four HTTP tests deselected; HTTP contract module not
  selected due to the known agent-session Windows event-loop limitation.
- Shared memory commerce/CSV parity: 2 passed, 5 deselected.
- Ruff lint and formatting pass; strict mypy passes (29 source files).
- OpenAPI partial snapshot regenerated; schema/security drift check passes.

Unverified for this new code state: complete HTTP suite and updated Firestore
import integration. Developer terminal commands remain in api/README.md. No full
project.py verify, secret audit or release readiness claimed. No tasks marked done,
commits, pushes, deployments or real credentials used. Allocation/verification,
SMS confirmation, outbox and automatic reinvestigation remain pending. Statement
import alone never changes any order/payment status or allocates funds.
