# Backend review and contract iteration — 2026-12-01

Base: 88d96f3 on main. All backend work remains uncommitted locally. No branch
creation retried after the prior permission failure; no commits/pushes/deployments.

User confirmed dependency installation. Runtime .venv Python 3.14.7.

Fixed import/format, deprecated type annotations and strict typing failures.
Narrow firebase-admin import-untyped annotation documents the untyped third-party
SDK; local code remains checked with strict mypy. Broad exception catch at the
final HTTP boundary is intentional to avoid leaking private exception details.

Added bounded order/audit listing, typed response schemas, actual Bearer security
metadata, safe error schema declarations, disabled unauthenticated documentation
routes, CSP and referrer headers. Generated api/openapi.json for partial contract
review. This is not an approved complete frontend API contract.

Tests added: response/model compatibility, pagination/tenant boundaries, write
schema rejection, token adapter revocation checks and safe failure with mocked
Firebase SDK, auth-provider fail-closed behavior, OpenAPI security/error/snapshot
checks. Hypothesis tests run 40 generated stock/reservation sequences with replay.

Executed:
- Ruff check --config api/pyproject.toml api: passed after corrections.
- Ruff format: source formatted.
- Mypy --config-file api/pyproject.toml api: strict check passed, 21 source files.
- pytest api/tests/domain api/tests/test_contract_static.py api/tests/test_app.py
  with four HTTP tests deselected: 37 passed, 4 deselected; HTTP contract test
  module was not selected. One upstream TestClient/httpx deprecation warning.

BLOCKER: Full pytest stalled at the first TestClient request. Diagnostic
faulthandler trace shows Python 3.14 Windows asyncio event-loop construction stuck
in socket._fallback_socketpair -> accept, before application execution. Stopped
both affected runs. No loopback/security bypass attempted. HTTP tests remain
unchanged and must be executed from a normal developer terminal. Missing HTTP
validation is not a PASS. Cannot claim a full baseline or project.py verify.

Current next work: Firestore UoW/persistence design (avoid persisting the entire
memory tenant snapshot or unbounded collection scans), emulator parity and auth
composition, followed by statement import and transactional allocation/outbox.
Do not automatically wire MemoryRepository into production or call real services.
Release gates and independent reviewer signoff remain outstanding.
