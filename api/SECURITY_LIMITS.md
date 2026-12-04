# API admission and request quotas

All HTTP requests, including health, unknown routes and CORS preflight, pass a
process-local sliding window of 120 requests per peer IP per 60 seconds. At most
4096 active IP keys are retained; keys are process-secret HMACs, never raw addresses.
At capacity, new keys receive 503 rather than evicting an active budget. This
control resets on restart and scales independently per API process.

At most 32 requests proceed concurrently in each process. Request bodies are
buffered before parsing, capped at 1 MiB and 4096 chunks including empty chunks.
The actual stream length is checked even without Content-Length. Invalid,
duplicate, inconsistent or conflicting framing is rejected. Body rejection uses
413, malformed framing uses 400, exhausted concurrency uses 503, and quota
exhaustion uses 429. Errors retain request IDs, security headers and allowlisted
CORS; 429 and admission 503 expose Retry-After: 60.

Authenticated tenant API requests additionally reserve two budgets atomically:
120 reads or 30 writes per user per seller, plus 600 total requests per seller.
These use UTC minute buckets, allowing bursts across a minute boundary. Replays
and authenticated requests that later fail validation/authorization can consume a
budget. This does not change business idempotency. Clock rollback cannot reset a
live bucket. Repository conflicts fail closed with 503.

The budgets live in sellers/{sid}/api_limits/{key}, with schema_version,
created_at, updated_at, bucket, count and optimistic version. User keys use a UID
digest; tenant_all is shared. Membership and role are rechecked in the same
transaction. Stable documents are overwritten each minute, avoiding per-request
or per-minute document growth. No client API edits quota state; Firebase client
rules remain deny by default. These counters are internal admission metadata,
not agent actions or financial/audit records.

POST /evidence additionally reserves a user-upload bucket of ten requests per
seller per UTC minute. Upload, ordinary write and tenant budgets commit together;
denial increments none of them. Replays count toward admission quotas. The new
image path also has two nonblocking decoder slots per process and bounded decoded
dimensions; see EVIDENCE_INGESTION.md. Other specialized ingestion/copilot budgets
remain pending.

The process trusts the ASGI client address. Local startup disables proxy header
rewriting. A deployed proxy must supply an independently reviewed trustworthy
peer identity; do not enable arbitrary forwarded-header trust. This is not a
distributed IP/edge limiter. Edge connection/header/read timeouts, slow-upload
deadlines, distributed load measurements, dedicated ingestion/copilot budgets and
provider cost caps remain release work. A stalled upload can retain an in-flight
slot until the transport closes it. There is no release-readiness claim.
