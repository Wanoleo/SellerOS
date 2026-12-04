# Backend security admission and quotas — 2026-12-01

Assignment: user explicitly owns and assigns the entire backend workstream;
frontend and AI integration belong to other teammates. Local implementation may
continue without a separate backlog ID. This iteration implements part of T-006
and SEC-23/26 plus workload controls; it does not mark any task complete.

Baseline supplied by user: 168 unit/API tests and 21 Firebase emulator integration
tests passed, exit 0. Recorded in backend-auth-startup.md.

Tests first: six initial quota/body cases failed collection because the new module
did not exist, then passed after implementation. Added concurrent admission,
rollback, clock rollback, membership, tenant budget, storage corruption, framing,
streamed size, disconnect, CORS and recovery tests. Three HTTP integration-style
cases cover error envelope/security/CORS, oversized requests before authentication,
and limited replay without duplicate business effects. A memory/Firestore parity
case tests quota contention, service recreation, tenant separation and reset.

Changed: versioned RateWindow storage in both repositories, strict codec support,
transactional user/seller quota service, pure ASGI buffered admission middleware,
authentication dependency wiring, loopback startup proxy setting. No new routes
or schema changes; existing OpenAPI snapshot remains authoritative.

DECISION: default policy uses per-minute user read/write budgets of 120/30 and
tenant total 600; IP sliding window 120/60s, bounded 4096 keys, request body 1 MiB,
4096 chunks and 32 in-flight requests per process. No specification gave numeric
API limits. Dedicated ingestion/copilot quotas remain future work. Authenticated
budgets persist across processes; IP and concurrency budgets are process-local.
See api/SECURITY_LIMITS.md for boundary behavior and deployment limitations.

Review: all quota documents read before staging writes; both counters commit
atomically and membership is rechecked. Contention errors deny the request.
Stable per-user keys bound document growth to membership rather than traffic.
No raw IP, token or request body enters logs or quota documents. Preflight now
passes admission before CORS; early failures preserve allowlisted CORS headers.
The deadline/edge controls listed in SECURITY_LIMITS.md remain incomplete.

Validation results are appended below after final checks. Full updated HTTP and
Firestore execution still requires the developer terminal due to the known
agent-session Windows event-loop limitation. No skip was added to test files.
No protected specification edits, task status edits, commits, pushes, cloud calls,
credentials, release/deploy actions or real customer data.

Executed validation: 164 selected unit tests passed before adding the final auth
dependency test; all 19 quota/admission tests subsequently passed, including that
dependency test. Memory integration parity passed (one case; Firestore case not
selected). Ruff lint/format and strict mypy pass (52 source files). Collection:
190 unit/API cases and 23 integration cases. The three new TestClient scenarios
and actual Firestore contention still require developer-terminal execution.
The repository-wide scripts/project.py gate remains missing; no full-gate claim.

Final regression after all edits: 165 selected tests passed, four deselected, in
3.47s (three HTTP modules excluded from this local run). Final Ruff check and
format check passed, strict mypy passed for 52 source files.

Developer-terminal confirmation: all 190 unit/API tests passed in 3.75s, all 23
emulator integration tests passed in 32.56s, script exit 0. This validates the new
HTTP rejections and Firestore quota cases. The existing deprecation warning remains.
