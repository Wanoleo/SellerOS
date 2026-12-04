# Owner payment reconsideration

POST /sellers/{sid}/orders/{oid}/override-payment uses Firebase bearer authentication
and an Idempotency-Key. The request contains expected_version (the current order
version, not claim version) and reason (1–1000 characters, not whitespace-only).
Unknown fields and non-integer versions are rejected. The response is 202 with
{"run_id": "opaque-job-id"}.

This is reconsideration only. The service rechecks current owner membership in a
transaction, requires a held prepaid order and exactly one non-rejected claim for
its current evidence version, and persists a kind=override approval plus its
reason, an audited investigation job and the idempotent result together. Queue
exhaustion, stale versions, conflicting keys or authorization failure roll back
the entire transaction. A replay returns the same job without another approval.

The request does not change payment/order status, create an allocation, approve
dispatch, or inject the reason into an agent prompt. The worker still runs all
deterministic matching/allocation gates. Without a merchant record, the order stays
held even if a faulty matcher proposes VERIFIED. A later matching record may allow
verification; dispatch still needs a separate current human dispatch approval.

This initial policy refuses COD, verified, rejected, non-held and closed orders.
It refuses missing or ambiguous current claims rather than choosing arbitrarily.
Use the existing claim re-investigation path for eligible broader cases; shipped
payment disputes require incident handling, not this route. Override approvals
cannot satisfy dispatch guards. Background jobs cannot create human override or
dispatch approvals through the service methods.

Approval storage now has kind (dispatch/override) and optional reason. Legacy
approvals lacking both decode as dispatch. Repository dispatch lookup filters
override records; dispatch guard also independently checks kind. Approval writes
are create-only in both repositories. Dispatch HTTP responses add the typed kind
and reason fields; api/openapi.json has been regenerated for frontend integration.

The queue is durable, but an autonomous worker transport and the teammate's actual
reconciler/agent integration remain pending. Local bootstrap without an injected
reconciler never verifies payments. No live bank, courier or messaging action is
provided by this endpoint. The worker-context guard is cooperative application
enforcement; agent tools must never expose human approval methods or clear that
context. It is not a security sandbox for arbitrary trusted Python plugins.
