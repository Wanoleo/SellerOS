# Reservation settings and expiry

GET /sellers/{sid}/settings returns reservation_ttl_seconds and version. This
initial settings API covers reservation TTL only; other planned settings remain
unimplemented. Members may read; only a currently authenticated owner may POST an
update. POST requires Idempotency-Key and a body such as:

```json
{"expected_version": 1, "reservation_ttl_seconds": 1800}
```

TTL must be an integer from 60 through 604800 seconds. Null disables expiry for
future orders. The default is disabled (null, version 1); the first saved update
becomes version 2. Unknown fields and booleans/floats are rejected. Updates are
audited, version checked, idempotent and prohibited from background job contexts.
The tenant-scoped document is settings/reservation. Concurrent order creation
reads this policy in its reservation transaction.

New orders record confirmed_at in UTC. New prepaid orders with TTL enabled record
reservation_expires_at. Changing/disabling TTL does not rewrite existing deadlines.
COD orders never get an expiry deadline. Legacy orders lacking these fields decode
with null timestamps and are never assigned an inferred deadline.

Automatic expiry is deliberately limited to unclaimed prepaid AWAITING orders
with evidence_version=0, an eligible state (DRAFT/CONFIRMED/HELD), and no current
claim or allocation. Any payment claim atomically cancels the deadline and holds
stock for investigation. New evidence invalidation also cancels the deadline.
Held payment disputes, verified orders, dispatch-ready orders, COD and closed
orders require their existing/manual lifecycle. Expiry never moves payment status
or money. A claim arriving after expiry must be handled by a future incident path;
the backend refuses to reopen or verify a closed order automatically.

Each expiry transaction rechecks membership, expected order version, eligibility,
actual deadline and every product's reserved stock; then releases all lines,
marks EXPIRED, clears the deadline, increments versions, appends audit and stores
the replay together. Failure on any line rolls back all changes. Concurrent
expiry/cancel/claim operations serialize through the order/product reads. Replay
never releases stock twice. No browser/client timestamp controls expiry.

The internal poll queries at most ten results per eligible state, returns at most
ten orders, and processes each in a separate transaction. Stale versions or clock
rollback are retried on a later poll. Protected/corrupt reservations and repository
failures are surfaced rather than silently reported as an empty successful batch.
Previously committed expiries remain committed if a later item fails.

For the synthetic local environment, open another terminal with the same emulator
environment variables as LOCAL_SETUP.md. Run once:

```cmd
.\.venv\Scripts\python.exe -m api.reservation_worker --seller-id demo-bakery --actor-uid demo-owner
```

Add --watch to poll every ten seconds; --poll-seconds accepts 5–60. Ctrl+C stops
the loop and closes SDK resources. The command checks the current membership each
batch. It is a trusted local operator tool, guarded by create_emulator_app: local/
test only, demo project, fake/recorded mode and loopback Auth/Firestore. It cannot
select real/cloud credentials. It prints synthetic order IDs or safe error codes.
The API does not start a hidden worker, and setting TTL alone does not start one.
Production scheduling, worker identity/deployment and capacity measurements remain
pending. The committed Firestore expiry index requires normal reviewed deployment.
