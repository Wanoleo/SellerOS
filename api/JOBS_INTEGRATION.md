# Durable job/outbox integration — draft for team review

The outbox currently supports deterministic claim investigation only. It does not
send messages, call couriers, start Gemini or provision worker infrastructure.
Only a trusted server registry selects handlers; customer/model data never selects
Python functions, tenant context, worker identity or a tool allowlist.

## Composition

Use the same repository and coherent Clock for all services:

```python
jobs = JobService(repo, clock=clock)
payments = PaymentService(
    repo,
    clock=clock,
    reference_key=reference_key_bytes,
    reconciler=reviewed_deterministic_reconciler,
    claim_scheduler=jobs.stage_claim_event,
)
jobs.handlers[JobKind.INVESTIGATE_CLAIM] = ReconcileClaimHandler(payments)
app = create_app(settings, commerce=payments, jobs=jobs, token_verifier=verifier)
```

Names above are supplied by the reviewed composition root. No credentials or
reconciler are discovered/created automatically. `create_app` rejects job/business
services with different repository instances. Missing job service returns 503.

`claim_scheduler` is opt-in. Its staging hook adds the event inside the existing
claim transaction, along with the hold, audit and capacity counter. Do not call
`repo.run()` or external services from the hook. Queue saturation rejects the whole
claim transaction, so ingestion must propagate/retry backpressure honestly. A caller
must not acknowledge a customer message as accepted before its durable transaction.
CSV-import fanout and related-claim orchestration are not wired automatically yet.

## HTTP admission

POST `/sellers/{sid}/claims/{cid}/reinvestigate` with Bearer authorization,
Idempotency-Key and `{ "expected_version": 1 }` returns 202 `{ "run_id": "..." }`.
Admission verifies tenant membership, current claim/evidence version and order
state, then commits job/capacity/audit/replay together. Queue maximum is 10 active
jobs per seller; full queues return 429 and Retry-After. The response never exposes
lease tokens. This follows the planned reinvestigation route; snapshot changes
still require team review before frontend integration.

Job status/cancel/worker HTTP routes are intentionally absent: they need an approved
contract and appropriate internal worker authentication. GET orders remains the
current business-state source. A completed job is a historical execution result;
later evidence can still hold the order. Always re-read state for sensitive actions.

## Worker lifecycle

An explicitly authorized, tenant-scoped internal worker can poll `due_jobs(actor)`
and call `run_once(worker_actor, job_id, worker_id)`. No tenant enumeration or worker
daemon/transport is provided. Worker identity must come from trusted server context.
The requested user's membership is refreshed before invoking the handler, and every
business mutation rechecks membership inside its transaction.

Jobs have queued/running/waiting_human/succeeded/failed/cancelled states, immutable
payloads, optimistic versions, a 120s deadline, renewable 30s lease, unique lease
token and at most three starts (initial + two retries). Due queries and queue
counters are bounded and transactional. `next_attempt` is the persisted backoff
field; the Python model calls it `not_before`. Waiting-human jobs keep a capacity
slot until an authorized operator cancels/resolves them. Terminal transitions free
the slot once. Failed jobs remain available for review rather than silently vanish.

Known transient failures use bounded exponential delay with deterministic jitter.
Unknown errors fail closed with a safe code; raw exception text is never stored.
Ambiguous outcomes become waiting_human and are never automatically repeated.
Missing handlers/revoked membership do not execute work.

## Fencing and effect safety

Business services read the current job fence within every worker-originated
mutation, before and after work. Cancelling/reassigning the job conflicts with a
concurrent Firestore mutation; an old token cannot continue writes. Broker cancel
operations independently authorize the actor/version and revoke the fence; they
cannot require their own fence to stay RUNNING after cancellation. Cancellation
prevents future writes; it does not reverse earlier committed business actions.

The stable handler idempotency key must survive retries/restarts. Financial commit
followed by a worker crash is recovered using the same domain idempotency result,
not by creating another allocation. No exactly-once external-delivery guarantee is
claimed. Future outbound adapters need provider idempotency or reconciliation and
must classify ambiguous responses for manual review.

Deadlines are cooperative: handlers must enforce provider/network timeouts, renew
long work and call services in the current execution context. Escaping to another
thread/process/HTTP service needs reviewed fence propagation. There is no hard
process interruption or transport authentication implementation here. Completion
after lease expiry becomes manual review. These limitations are release blockers
for general-purpose external/agent work, not reasons to weaken the financial guard.

Run the full unit/API suite and emulator suite from README.md. New integration
cases cover atomic claim events, queue/lease races and a crash after payment commit.
