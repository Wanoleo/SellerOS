# Catalog management and stock thresholds — 2026-12-01

Scope: complete backend assignment, extending the minimal product create/list
foundation toward T-023/FR-4.4/FR-9.4. Baseline developer confirmation: 271 unit/API
tests and all 37 emulator tests passed, including the nested-query fix.

Tests first: eight initial catalog cases failed because get/update/archive methods
and threshold support were missing. Implemented the behavior, then added legacy
storage/replay compatibility, strict threshold=3.0 rejection on replay, and derived
stock-status tests. Eight HTTP cases cover lifecycle/CORS and safe rejection;
four memory/Firestore parity/race cases and a real Auth owner/staff case exercise
the persistence and privilege boundary.

Changed: low_stock_threshold and archived on Product, domain constraints, single
product retrieval, owner/human versioned update/archive/restore, archived SKU guard
in order confirmation, API response stock flags computed in code, typed GET/PUT/
DELETE contract, PUT/DELETE CORS admission and regenerated OpenAPI (15 paths).
Existing repositories/codecs support the additive dataclass fields; no new query
or schema migration. Create default-threshold request hashes remain compatible.

DECISION: edits to existing product price/floor/stock/status are human-owner-only;
existing initial create permissions retained. Archive preserves history, keeps
stock intact and requires no reservations. Inventory reads include archive state
rather than hiding legacy products through a missing-field query. Restoration uses
explicit PUT archived=false. Threshold defaults to 3, inclusive low-stock boundary.
Available stock means physical unreserved units; archive controls orderability.

Review: membership and current product version checked in transaction; reservation
count retained, stock floor enforced by domain model, archive blocked when reserved.
New order creation and archive/stock updates conflict through shared product reads.
Confirmed order totals retain their original prices. Audit/replay and product
commit together. Default threshold is validated before replay lookup so a float
equal to the default cannot reuse an older integer request hash.

Validation: selected regression 223 tests passed in 5.26s, four original TestClient
cases deselected and eight HTTP modules excluded due to the known session event-
loop limitation. Two new memory integration cases pass. Ruff lint/format and strict
mypy pass (72 source files). Full collection: 290 unit/API and 42 integration cases.
Eight new HTTP, two actual Firestore cases and one real Auth case still require
developer-terminal execution. No test-file skip or full project gate claim.

No new dependencies, deployment/cloud resource, credentials/customer data, external
messages, commit/push/merge, task status or protected specification edit. Photos,
variants, negotiation policy and remaining backend features are still pending.
See api/CATALOG_MANAGEMENT.md for frontend contract and policy decisions.

Developer-terminal confirmation: 290 unit/API tests passed in 9.49s; 42 emulator
integrations passed in 65.86s, script exit 0. Includes catalog HTTP contracts,
Firestore archive/reservation contention and real Auth owner/staff enforcement.
The existing deprecation warning remains. These precede evidence upload changes.
