# Backend evidence graph slice

Baseline confirmed by developer: 316 unit/API and 45 Firebase emulator integration
tests passed. Added immutable seller-scoped graph nodes/edges and memory/Firestore
adapters with strict document codec support. Order, reservation, claim, merchant
row, allocation, duplicate evidence, audit event and simulated shipment hooks stage
within canonical transactions; failed graph writes roll back the whole operation.

GET /sellers/{sid}/graph accepts exactly one order_id or txn_id and uses normal
authentication, membership and read quotas. Query assembly has explicit connected
order/reference/node/edge bounds, immutable provenance and current status overlays.
No financial decisions run through graph reads. Missing merchant records cannot
produce claim allocation links. Reference relationships are distinguished from
verified allocations by edge basis. Historical allocations remain explicitly
historical after evidence invalidation. Legacy history is flagged, never invented.

Added ten service/codec/rollback/bounds tests, four HTTP cases and four repository
parity integration cases. Local validation: 253 selected tests passed; four
original TestClient cases deselected and ten HTTP modules excluded due to the
known sandbox event-loop limitation. Sixteen memory integration tests passed.
Ruff lint/format and strict mypy pass (87 source files). OpenAPI snapshot updated;
collection totals 330 unit/API and 49 integration cases. New HTTP/actual Firestore
gates remain pending developer terminal execution; no full-pass claim.

Updated local launch commands to disable raw-query access logging. No cloud
resources, real customer data, external messages, commits, pushes or deployment.
Conversation/message order binding, individual rule finding provenance, controlled
legacy backfill and production operations remain pending. Integration contract:
api/EVIDENCE_GRAPH.md. No protected specifications or task statuses changed.

Developer subsequently confirmed both complete gates for the graph slice:
330 unit/API tests and 49 Firebase emulator integration tests passed.
