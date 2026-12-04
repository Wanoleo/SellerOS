# Backend repeat audit - 2 December 2026

User assignment: rerun the audit and fix any problems found. Scope is the local
backend, without commit/push/deployment, live credentials or real-user data.

Changed: request admission body deadlines, Firestore erasure traversal and root
cleanup, explicit JSON order confirmation, complete per-action graph hash coverage,
regression tests, 408 OpenAPI error documentation and current backend handoff.

DECISION: use one ten-second body deadline across all chunks; expiration returns
408 and closes the incomplete connection. Existing concurrency, byte and chunk
caps remain enforced; ordinary and SSE slots release on every exit path.

DECISION: include missing Firestore parents during erasure. Preserve unknown
message descendants and fail for reviewed cleanup instead of returning false
completion. Delete tenant-root profile fields while preserving the subordinate
deny fence and minimal requester-HMAC receipt.

DECISION: hash an action after staging its own graph provenance, before appending
the audit event. Graph records reference event IDs, so this has no circular hash.

Verification: 423 unit/API and 67 emulator integration tests passed; Ruff/format
and strict mypy passed; twenty processes each passed eight concurrency/lease/fence
tests; two synthetic golden runs and 60/60 rule/ledger evaluation cases passed.
Dependency and secret-scan results are recorded with the repeat-audit report.

See evidence/audit/BACKEND_REPEAT_AUDIT_2026-12-02.md for before/fix/after evidence,
exact source identification and remaining integration/production boundaries.
