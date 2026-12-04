# SellerOS backend - team integration readiness

Date: 2 December 2026 (PKT).

**Recommendation: YES - share this backend with the team for integration and code review.** It is not a production release or a completed frontend/AI system.

## Exact candidate

Base commit: `88d96f34ba77eb8b676344049fe79f198e3f0ae3`. These backend changes are local/uncommitted; the GitHub base commit does not contain them. Source digest: `de0b9383e4623c9e4d812eb95188c17baef197d31c47afe7fab77a08c7753c6f`. Per-file hashes for 169 source/test/configuration/handoff files are in `team-readiness-source-manifest.json`.

The final code is the third-audit source plus the catalog creation permission fix and a regression test. The quickstart/handoff documents were refreshed. This pass adds a reproducible real-HTTP smoke script as test evidence; it does not introduce a real AI or courier adapter.

## Fresh checks on this candidate

| Check | Result |
|---|---|
| Unit/API tests | 432 passed |
| Auth/Firestore/Storage integration suite | 77 passed; emulator script exit 0 |
| Ruff, formatting and strict mypy | Passed |
| Reliability | Twenty runs, eight passing cases each |
| Synthetic golden driver | Both runs passed |
| Backend rules/ledger evaluation | 60/60 passed, zero incorrect verifications within those fixtures |
| Dependency consistency/vulnerabilities | pip check passed; zero known advisory records |
| Offline checks and Gitleaks working tree/history | Passed; zero findings/leaks |
| Real loopback Uvicorn HTTP smoke | Passed with actual Auth/Firestore/Storage emulators |

Detailed command outputs use the team-readiness-*.log filenames in this directory. The live smoke's structured result is `team-readiness-live-smoke.json`. The existing Starlette/httpx deprecation warning remains non-failing. There were no test skips used to hide missing behavior.

## Running-system checks

The smoke starts an actual Uvicorn HTTP server on an ephemeral loopback port, logs synthetic users into the Auth emulator, and uses HTTP requests rather than TestClient for the public API. It verifies:

- Minimal health, missing-authentication denial and cross-tenant denial.
- Owner catalog creation, staff denial, staff reads and idempotent replay.
- Private receipt upload/read, unauthenticated content denial, and a payment hold without merchant evidence.
- Confirmed merchant CSV import and actual configured worker reconciliation.
- Human dispatch approval, simulated shipment, stock decrement and reservation release.
- Graph/metrics/audit reads and authenticated SSE event delivery/disconnect.

The worker is invoked by the smoke driver using the configured backend services. The frontend, real model calls, external message delivery and courier booking are excluded; the shipment is explicitly simulated. This is a functional smoke, not a sustained production capacity benchmark.

## Issue discovered and fixed during readiness testing

The first live run found that product creation allowed staff to set catalog prices/floors, while updates/archive were owner-only. Creation now checks current owner membership inside the transaction, consistent with the other catalog controls. A new HTTP regression verifies a staff creation request returns 403 without changing products or audit history. The live flow and all full checks above were rerun after this fix. Earlier failed smoke output was replaced by the final passing run.

## Sharing and next steps

The prepared source bundle is `evidence/handoff/SellerOS-Backend-Team-Handoff.zip`. It is an overlay/review candidate for the existing SellerOS repository, not a standalone installer. It includes source, pinned constraints, API contract, setup guide, current evidence and source manifest. It excludes Git metadata, local runtime/tool binaries, virtual environments, caches, real environment files and Firebase debug logs. The archive checksum is in the adjacent .sha256 file. Review/merge it on the team's integration branch; do not blindly overwrite teammate changes.

Frontend owner: start with `api/TEAM_QUICKSTART.md` and `api/openapi.json`. Use the Auth emulator, bearer headers, seller scope, Idempotency-Key and expected versions. AI owner: implement the typed receipt/voice adapters and reviewed sales handlers, preserving untrusted-input and deterministic-payment boundaries described in `api/BACKEND_HANDOFF.md`.

Keep production erasure disabled. Real AI/frontend acceptance, deployed IAM/provider permissions, independent review, cloud writer-drain/deletion/backup checks, container/remote CI verification and rollback drills remain release gates. Larger-data limits and the single-process emulator constraint are documented in the handoff.

No commit, push, team message, deployment or real customer-data processing was performed. All runtime checks used synthetic data. The source is ready to send as an integration candidate within these documented boundaries.
