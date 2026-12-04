# Read-only legacy reply migration preparation - 4 December 2026

Continued the existing user assignment to finish backend/full-feature work while
the user is away. Preserved current worktree and Antigravity client ownership.
No credentials, cloud writes, commits, pushes, deployment or migration execution.

Added `api/security/reply_migration.py`, a pure in-memory planner for one current
conversation and up to 100 historical replay snapshots. It validates the complete
supplied batch before preparing encrypted legacy human-reply replacements using
the existing vault envelope. Tenant, conversation, customer, creation time,
version/history prefix and latest-response bindings must agree. Existing sealed
payloads authenticate before planning. Tombstone conflicts require manual review;
the helper never restores expired data. Source values, IDs, versions and times
remain unchanged. There is no repository/write/apply API.

`api/REPLY_MIGRATION.md` explains snapshot completeness, backup/restore, source
freshness, replay digest preservation and audit requirements for an independently
reviewed future writer. This does NOT migrate old plaintext or complete privacy.

Tests first: initial targeted test command failed collection because the module
did not exist. After implementation, seven planner tests passed within this
focused regression command:

```powershell
.\.venv\Scripts\python.exe -m pytest api/tests/test_reply_migration.py api/tests/test_private_replies.py api/tests/test_reply_retention.py api/tests/test_conversation_takeover.py api/tests/test_sales_context.py api/tests/test_sales_gateway.py -q
```

Observed **37 passed**, exit 0. Covers decryption/roundtrip, source immutability,
idempotent preparation, wrong keys, tenant/history mismatches, pre-retention replay,
unbound latest response, bounded/duplicate/missing-live snapshots, tombstones,
agent replies and the full 100-replay boundary.

`.\.venv\Scripts\python.exe scripts/project.py lint`: passed, ruff/check/format
and mypy (197 source files). One unused test binding was corrected before rerun.
Full baseline/emulator checks remain blocked as documented in reply-retention.md;
these focused passes do not replace them. Broader backend domain/service suite
covering payments/jobs/sales/operations/approvals/override/reservation/limits/
statements/adapters/graph/receipts/copilot/advisory: **231 passed**, exit 0. Exact
selected files are retained in the continuation evidence. Later combined suite
passed 349 cases; final offline security and directory/git-history secret scans
passed. See `backend-away-continuation.md` for exact commands and remaining gates.

DECISION: prepare reviewable migration logic without any storage writes or
credential-loading CLI. No automatic legacy migration is authorized or run.
