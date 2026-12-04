# Background jobs / outbox iteration — 2026-12-01

Developer supplied prior validation: 129 unit/API tests passed in 3.74s; all 11
emulator cases passed in 7.47s, exit 0. These results precede this iteration.

Implemented durable tenant-scoped job metadata and transactional 10-slot capacity,
bounded polling, optimistic state transitions, 30s renewable leases with epoch
tokens, 120s admission deadlines, three total attempts, delayed retries with jitter,
manual review for ambiguous/late completion and safe terminal error codes.

Optional claim-event staging commits claim/hold/job/counter/audit together. Pure
staging callbacks never nest database transactions. Added ReconcileClaimHandler,
stable domain idempotency on retry and requestor-membership revalidation.

Added context-local worker fencing to business mutations, checked within their
transactions before/after actions. Scope/token/state/time mismatch rejects writes.
Broker cancellation independently validates membership/version, revokes the fence
and restores caller context. This exception to the business fence is needed so a
valid cancellation can commit; it is not an authorization bypass or public tool.

POST claims/{cid}/reinvestigate now admits a durable run with the existing API
contract's 202/run_id shape. Missing service fails 503; queue full returns 429 with
Retry-After, exposed through CORS. No job-status or internal-worker API extension.
Generated OpenAPI snapshot and auth/security contract checks updated.

Test-first job cases cover capacity/lease races, expiry, retry bounds, cancellation,
cross-tenant fencing, caller revocation, crash after business commit, codec and
atomic event rollback. Review caught a cancellation/post-fence interaction and
typing issues; corrected before final passing checks. No tests disabled permanently.

Current executed results:
- 18 new job tests pass; 128 selected unit/property/schema/settings/service tests
  pass. Four original HTTP tests deselected; HTTP modules not selected due to the
  known agent-session Windows event-loop limitation.
- Four memory integration scenarios pass; 11 actual-emulator scenarios not executed
  here. Full updated suites collect: 150 unit/API tests and 15 integration cases.
- Strict mypy passes (40 source files); Ruff lint/format passes.

Estimate: approximately 40% of planned backend implementation, excluding frontend
and AI implementations. This is a broad scope estimate, not a test-count ratio or
an approved task completion status. Major remaining areas include real auth/app
composition, channel/message/evidence ingestion, SMS confirmation, graph/feed and
dashboard data, settings/catalog gaps, API limits, CI/security/reliability gates,
worker transport/deployment and integration with the teammate's reconciler/agents.

No actual outbound action, provider call, worker deployment, credentials, cloud
resources, commits/pushes, task status changes or release-readiness claim. See
api/JOBS_INTEGRATION.md for contracts and cooperative deadline/transport limitations.
