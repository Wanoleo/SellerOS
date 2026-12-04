# Backend owner reconsideration — 2026-12-01

Scope: complete-backend assignment clarified by user; AI and frontend implemented
by teammates. Current AGENTS instructions replace prior task-assignment rules.
This slice fills the planned override-payment route in ARCHITECTURE section 7 and
API.md, and its T-021/SEC-46 service behavior. No task status or reviewed release
completion is claimed.

Baseline developer confirmation: 190 unit/API tests and 23 emulator integration
tests passed, exit 0; recorded in backend-api-limits.md.

Tests first: nine cases initially failed because the method was missing. After
implementation eight passed; one fixture incorrectly attempted evidence_version=0,
which the existing domain validator correctly refused. Fixed that fixture to use
a valid differing version; all cases pass. Added a tenth case for legacy approval
decode, invalid kinds/reasons and create-only immutability.

Changed: typed request and planned 202/run_id route, transactional owner-only
request_payment_override in JobService, required bounded reason, current-claim
lookup in both repositories, kind/reason on approvals, dispatch-kind enforcement,
legacy storage compatibility and human-context guard on both approval operations.
OpenAPI snapshot and its expected inventory updated from 8 to 9 paths; all tenant
operations still require bearer auth. Integration notes: api/PAYMENT_OVERRIDE.md.

DECISION: reconsider only held prepaid orders with exactly one current claim;
refuse already verified/rejected, non-held, closed, missing or ambiguous cases.
No reversal policy or payment override bypass was invented. Rejected claims remain
terminal. An approval records intent and queues re-investigation without modifying
money, allocation or status. Existing dispatch and ledger gates remain mandatory.

Review: membership, expected order version, current claims and queue capacity read
in the same transaction; approval, job, audit and replay staged and committed
atomically. Queue-full path leaves no approval. Current worker contexts cannot
create human approvals. Both dispatch lookup and service guard reject override
approval records. Legacy approval records retain dispatch semantics.

Validation: 175 selected unit/domain/property/codec/contract tests pass in 3.61s;
four original TestClient cases deselected and four HTTP test modules excluded due
to the known agent-session event-loop limitation. New memory integration scenario
passes, proving missing merchant record holds, later matching statement verifies,
and distinct human dispatch approval remains necessary. Ruff lint/format and
strict mypy pass (55 source files). Full suites collect 209 unit/API and 25
integration cases; nine new HTTP cases and actual Firestore parity require the
developer terminal. No test-file skips added. No full project runner gate claimed.

No new dependencies, cloud resources, real credentials/customer data, outbound
messages, commits, pushes, merges or deployment. Worker transport and actual AI/
reconciler integration remain pending; this is not a release-ready backend.

Developer-terminal confirmation: 209 unit/API tests passed in 3.84s; 25 emulator
integration tests passed in 40.40s, script exit 0. Includes new reconsideration
HTTP cases and Firestore parity. The existing deprecation warning remains.
