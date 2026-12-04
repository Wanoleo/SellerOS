# Backend core iteration — 2026-12-01

Scope: user explicitly assigned backend implementation and requested independent
parallel development with review at every step. Local implementation only; no task
checkbox, commit, push, merge, cloud provisioning or deployment performed.

DECISION: internal deterministic objects use standard-library dataclasses, with
Pydantic v2 at HTTP input boundaries. This permits domain tests on Python 3.14
despite the package server being unreachable; it does not change the agreed stack.

DECISION: VERIFIED can become CLAIMED on new evidence before shipment, consistent
with DATABASE's stale-approval invalidation requirement. Already dispatched orders
are blocked pending an incident workflow. This extension needs integration review.

Implemented:
- Tenant-scoped repository protocol and synthetic in-memory transactional fake.
- Catalog-derived money totals, stock reserve/release/consume and rollback.
- Idempotency scoped to tenant, actor and operation with payload mismatch checks.
- Membership re-check, state tables, allocation/dispatch guards, versioned approvals.
- Explicit opt-in simulated dispatch; approval invalidation on new evidence.
- Append-only audit records and isolated transaction snapshots.
- Initial Pydantic HTTP inputs, catalog/detail/approval routes, injectable token verifier.
- Firebase token adapter (not executed), packaging metadata and backend setup guide.

Limitations: full list in api/README.md. Memory persistence is not production-ready.
Firestore transactions, actual Firebase auth, HTTP routes, lint/types and complete
project verification must pass before these changes can be considered complete.

Environment: Python 3.14.7 in .venv. Dependency install failed with DNS getaddrinfo
errors for pypi.org. No cached wheels or global FastAPI/pytest installation exists.
No endpoint or Firebase execution is claimed. Independent review still required.

Executed checks (exit 0):
- `.venv/Scripts/python.exe -m unittest discover -s api/tests/domain -v`: 20 passed.
- Two concurrent stock/idempotency tests repeated 20 times: 40 passed.
- AST parse of all 18 Python files and TOML parse of api/pyproject.toml passed.

Review: allocation guard tightened to require an actual committed allocation even
for a zero-total VERIFIED order. Added negative tests for forged membership roles,
invalid IDs, duplicate order lines, noninteger money, stale evidence and disabled
simulation. Snapshot escape and audit rewriting tests pass.

Next required local command (network-enabled terminal, repo root):
`.venv/Scripts/python.exe -m pip install -e "./api[dev,firebase]"`
Then execute the pytest, lint and type commands in api/README.md and address all
failures before proceeding to Firebase implementation. The full project.py gate
is still absent from the team's foundation and must not be represented as passing.
