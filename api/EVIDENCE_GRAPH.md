# Evidence graph API

`GET /sellers/{sid}/graph?order_id=<id>` or `?txn_id=<reference>` requires a
Firebase bearer token and active membership in that seller. Provide exactly one
root. Unknown roots return 404, invalid roots 422. All data is read in a scoped
transaction. Reads never write or backfill records.

The response includes `nodes`, `edges`, `states`, `explanations`, `order_id`,
`reference_fingerprint` and `backfill_required`. Nodes include stable `id`, `kind`,
`ref_id`, `source`, UTC `ts`, fixed `label` and typed `data`. Edges include stable
identity, endpoints, provenance and `basis`. Use node IDs for frontend rendering;
use `states` for current order/payment status. Receipt nodes from claims describe
reported evidence; `data.uploaded` explicitly distinguishes a stored image.

Graph records live under each seller in `evidence_nodes` and `evidence_edges`.
Order/reservation events, claims, duplicates, merchant rows, ledger allocations
and simulated shipments stage graph writes in the same transaction as their
canonical changes. Failed writes roll back the entire operation. Replays do not
duplicate graph records. Records are immutable; later events extend history.

`matches` with `basis=reference` links a confirmed merchant row to a reference
fingerprint. It does not verify a customer claim. Claim-to-row `matches` and
`allocates` with `basis=allocation` are emitted only alongside a committed verified
allocation. Historical edges remain when new evidence changes current status.
The graph never decides or changes payment status. Screenshots remain insufficient
payment proof. Duplicate edges describe reported reference or image fingerprints.

Connected queries are bounded to five orders, five reference digests, 75 nodes
and 100 edges, in addition to repository transaction budgets. Oversized graphs
fail with 503 rather than silently dropping facts. Single-field equality queries
use Firestore's default indexes. Legacy orders without graph records return
`backfill_required=true`; no historical relationships are invented on reads.

Raw transaction references are HMAC normalized before lookup and are absent from
stored graph records and responses. Run Uvicorn with `--no-access-log` as shown
in LOCAL_SETUP.md: ordinary access logs include raw query strings. Application
request logging retains only generated request IDs, methods and status codes.

Scope still pending: conversation/message-to-order binding, per-rule explanation
records from the AI/reconciler adapter, controlled historical backfill, frontend
rendering and production operations. These are not implemented by this slice.
