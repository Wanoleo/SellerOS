# Reservation TTL, settings and expiry — 2026-12-01

Scope: backend assignment, completing the missing expiry portion of order stock
reservation (T-024/FR-4.2) and reservation settings portion of T-042. No task status
or reviewed release completion is claimed. Prior developer validation: 209
unit/API tests, 25 emulator integrations passed, exit 0.

Tests first: eleven initial cases failed because expiry/settings methods did not
exist; all passed after implementation. Additional tests cover claim/expiry and
cancel/expiry races, legacy codecs, local worker execution and resource cleanup.
Six new HTTP cases cover owner update/replay/disable, staff/tenant denial, strict
types, missing fields and unknown fields. Four memory/Firestore parity cases
cover persisted policy, restart, bounded due selection and claim/expiry contention.

Changed: opt-in versioned reservation settings, owner-only GET/POST settings API,
UTC confirmation/deadline on orders, domain validation, strict storage/replay
codecs, bounded repository expiry queries and index, atomic audited stock release,
idempotent bounded sweep, claim/evidence cancellation of auto-expiry, cancellation
deadline cleanup, emulator-only one-shot/watch worker and OpenAPI snapshot.
No dependencies or public expiry-mutation endpoint added.

DECISION: disabled by default; explicit seller TTL 60 seconds to seven days.
Only unclaimed AWAITING prepaid reservations auto-expire. Claims/disputes retain
stock for human review; screenshots never verify and a claimed order is not
treated as certainly unpaid. Policy changes affect future orders only. Legacy
orders without dates are not retroactively expired. Confirmed_at is distinct from
Firestore created_at metadata, which the codec already treats separately.

Review: policy is read in order creation transaction; membership/version checks and
all product releases, terminal order, audit and replay commit atomically. Queries
are bounded before per-order mutations; unexpected failures stop and surface a safe
error. A stale worker cannot overwrite a winning claim/cancel. Already committed
expiries remain durable across subsequent batch failure. The worker never uses
cloud credentials and only operates through the guarded synthetic bootstrap.

Validation: 190 selected tests passed, four original HTTP cases deselected and five
HTTP modules excluded due to known session event-loop limitations. Two memory
integration cases passed; actual Firestore and new HTTP execution still require
developer terminal verification. Ruff lint/format and strict mypy pass (60 source
files). Full suite collection is recorded after final checks below. Project-wide
verify runner is still absent; no full-gate or production-readiness claim.

Limitations: production scheduler/worker transport, broader settings, message/
evidence ingestion, financial incident handling and AI runtime integration remain
pending. Local TTL requires the explicit worker command to be running. No cloud
resource, real credential, real customer data, deployment, outbound provider call,
commit/push/merge, task status or protected specification edit.

Final checks: all 15 expiry/settings/worker unit cases and two memory integration
cases passed after review. Ruff lint/format passed (67 formatted files), strict
mypy passed for 60 source files. Full collection: 230 unit/API tests, 29 integration
cases. Six new HTTP cases and two actual Firestore cases remain pending developer
execution. Worker scheduling is explicit; enabling TTL alone starts no process.

Developer-terminal confirmation: 230 unit/API tests passed in 5.67s; 29 emulator
integration cases passed in 42.34s, script exit 0. Includes the new settings HTTP
cases, Firestore deadline query and claim/expiry contention. Deprecation warning
remains; these results precede message ingestion changes.
