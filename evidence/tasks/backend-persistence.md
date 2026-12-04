# Backend persistence iteration — 2026-12-01

Developer supplied terminal output for the prior full suite: 54 passed in 2 seconds,
one Starlette/httpx deprecation warning. This resolves the previous HTTP validation
gap for that earlier code state only; subsequent changes need a new full run.

Implemented document-level UnitOfWork and retryable repository callback protocol.
Commerce services now use this protocol instead of persisting a tenant snapshot.
MemoryRepository retains transaction() for existing synthetic fixture setup.
All service reads and writes verify membership within the transaction.

Firestore adapter stages writes until reads finish, commits stock/order/replay/audit
together, uses create preconditions for new docs, retries conflicts up to 5 attempts,
preserves created_at and writes schema_version/updated_at. Queries are bounded,
with overflow/read/write caps. Corrupt persisted amounts/states fail closed.
No payment-verification writer or arbitrary status endpoint was added.

Added strict storage codecs, an emulator-only anonymous-credential factory,
deny-all Firestore/Storage client rules, emulator/index configuration and a separate
integration suite. Integration suite intentionally fails when emulator config is
missing; it is not silently skipped by a unit-test pass.

Review findings corrected: callbacks recheck membership within transaction; ID
collisions cannot overwrite products/orders; corrupt metadata/replays fail safely;
query-after-staged-collection-write is rejected instead of returning stale records.
SDK conflict-exhaustion wrapper handled. SDK untyped constructor has a narrow
type-check annotation. Dataclass approval/audit IDs and UTC times are validated.

Unverified: real Firestore emulator behavior, index requirements, security rules,
Auth/Storage emulator behavior, HTTP regression after refactor, full project gate.
Firebase CLI and Java were not found in the session. No cloud resources, real
credentials, commits, pushes, task status changes or deployment were performed.

Mandatory next validation command is recorded in api/README.md. Full backend
remains incomplete: statement imports, allocation writer, outbox, evidence storage,
rate limits, remaining routes and AI integration still pending. Financial guard
depends on allocation writer updating the shared row/reference lock transactionally.

Checks after review fixes:
- 58 selected unit/property/schema/settings/persistence-adapter tests passed;
  four HTTP tests deselected and the HTTP contract module not selected due to the
  previously diagnosed event-loop limitation. No current full-suite pass claimed.
- Strict mypy passed (27 source files), Ruff lint/format passed (28 Python files).
- Firebase/index JSON parses successfully.
- Shared parity scenario passed against memory (1 passed, 4 deselected); Firestore,
  rules and concurrency integration scenarios still require running emulators.
- A syntax error introduced while adding metadata validation was caught by the
  checks and repaired; final syntax/lint/types/tests passed as above.
