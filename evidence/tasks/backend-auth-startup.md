# Firebase Auth and local app composition — 2026-12-01

Prior validation supplied by developer: 150 unit/API tests passed in 3.33s and 15
emulator cases passed in 24.16s, exit 0. These precede this iteration.

Added explicit synthetic local bootstrap with shared Firestore/clock/job/payment
services, real Firebase Admin token verifier and resource lifecycle. Named apps use
an explicit anonymous emulator credential, never default/cloud credential discovery.
Requires local/test, demo flag, fake/recorded mode, demo project and actual loopback
Auth/Firestore endpoints that agree with settings. SDK environment changes fail
closed; production cannot hide actual emulator variables using null field overrides.

Local factory enforces loopback clients, including mapped IPv6 loopback. Denials
retain the normal error envelope, request ID and safe request logs. TestClient's
synthetic host is accepted only with APP_ENV=test. No general API/network bypass.

Added non-destructive synthetic seed for fixed demo accounts/memberships, one
catalog product and a prepaid awaiting order. Stable idempotency prevents duplicate
stock reservations. Existing conflicting users/roles are not overwritten. Public
synthetic fixture password/reference key are restricted to this demo factory;
no real secret, user/customer data or token is committed or logged.

Reviewed installed Firebase Admin SDK initialization/token-verifier source to
confirm explicit project/credential/emulator behavior. Actual Auth integration
tests now obtain emulator password-login tokens and exercise owner API access,
membership denial, staff custom-role denial, disabled-user rejection, local-only
requests and repeated seeding. No new registration/role management API was added.
OpenAPI route inventory is unchanged. Setup instructions: api/LOCAL_SETUP.md.

Validation performed locally: 18 startup/config/UID/network-guard unit cases pass;
146 selected tests pass, four original HTTP cases deselected and HTTP modules not
selected due to the known agent-session event-loop limitation. Ruff lint/format
and strict mypy pass after fixing SDK typing/ASGI test annotations. Full updated
suites collect 168 unit/API and 21 integration tests; new Auth/network/seed scenarios
still need actual developer-terminal execution. No full project.py gate claimed.

Production bootstrap, actual storage/evidence APIs, rate limiting, session UX,
gateway/agent runtime, worker deployment and release hardening remain incomplete.
No cloud resources, real credentials, commits/pushes, task status edits or actual
outbound messages/provider calls were performed.

Review boundary after receiving the current AGENTS.md: no next task ID or merged
dependency evidence has been supplied. Further implementation awaits explicit task
assignment and clarification of local dependency work. Removed an unfinished rate
limit test draft that imported an implementation which does not exist; rate limits
remain explicitly unimplemented. Existing tests and implementation are retained.

Rechecked at this boundary: selected pytest command (excluding the two HTTP test
modules and four original TestClient cases) passed 146 tests, four deselected, in
3.25s. Ruff check passed, format check passed for 49 files, strict mypy passed for
45 source files. Collection passed for 168 unit/API and 21 integration cases.
Collection is not execution. scripts/project.py is still missing, so the mandatory
project verification gate remains unavailable. No task completion claimed.

Developer-terminal validation subsequently supplied: 168 unit/API tests passed in
4.27s; 21 emulator integration tests passed in 33.27s, process exit 0. This includes
the new Auth, loopback and repeatable seed cases. The httpx/Starlette deprecation
warning remains. These results precede the API admission/quota changes.

User clarified that their explicit assignment is the entire backend workstream,
with separate teammates owning frontend and AI integration. Continue local backend
implementation within that assignment without requesting individual task IDs.
Reviewed task status, commits, merges and release gates remain separate controls.
