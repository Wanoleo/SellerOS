# API contract
Authoritative route inventory: ARCHITECTURE §7. Generate OpenAPI from FastAPI and typed TypeScript client; commit snapshot, CI rejects unreviewed breaking changes. JSON UTF-8, IDs opaque, money integer paisa, timestamps ISO 8601 UTC; display PKT. No floats. All tenant routes verify Firebase ID token and membership before lookup. Staff read/manage allowed seller operations; owner-only override, settings, members, export/deletion. Copilot read only. No client-set seller role, status, price total or actor. Reject unknown fields on writes. GET /health returns minimal status, no dependency secrets.

| Operation | Request | Response / invariant |
|---|---|---|
| products POST | name, price_paisa, floor_price_paisa, stock | 201 product; floor <= price, nonnegative |
| messages POST | type, text or validated evidence reference, client_message_id | 202 run ID; repeated ID returns same result |
| orders GET/detail | cursor, limit <=100; opaque oid | 200 order with version, payment status, evidence summary |
| approve-dispatch POST | expected_version, reason if required | 200 approval; stale 409; no courier booking unless guard passes |
| override-payment POST | expected_version, reason | 202 reconsideration; never directly verified |
| statements/import POST | bounded CSV or SMS | 201 import ID, status, row errors; pending SMS until confirm |
| statements/confirm POST | expected_version | 200 confirmed; idempotent |
| claims/reinvestigate POST | expected_version | 202 run ID |
| graph GET | exactly one order_id or txn_id | bounded nodes/edges; tenant scoped |
| feed GET | last event cursor | SSE auth via fetch bearer header, reconnect/backfill, no token in URL |
| copilot/ask POST | bounded question | 200 grounded answer or 202 run ID; no mutations |
| audit/summary/recommendations GET | cursor/date where relevant | bounded tenant data |
| simulator POST | allowlisted scenario | staging/demo only; explicit flag and authorization |

Errors: 400 malformed, 401 missing/invalid auth, 403 insufficient role, 404 inaccessible object (avoid existence leak), 409 conflict/version/idempotency mismatch, 413 oversized, 422 validation, 429 quota with Retry-After, 503 dependency unavailable. Body `{code,message,request_id,details}`; safe details only. All mutating endpoints require idempotency key scoped to tenant, actor, route and payload hash; same key different hash ->409. Persist result with transaction; external side effects via outbox. Contract tests cover every endpoint, wrong tenant, wrong role, malformed payload, replay, concurrency, pagination and error schema. Proposed API extensions (uploads, job status, readiness) need coordinator-approved contract before use.
