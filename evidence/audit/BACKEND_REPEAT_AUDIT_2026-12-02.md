# SellerOS backend repeat audit

Date: 2 December 2026 (PKT). User request: rerun the audit and fix any problems.

**Result: four additional finding groups reproduced and fixed. Final local checks pass.** This is an implementation-agent review, not independent approval or production certification. Earlier passing counts did not establish that the implementation was defect-free.

## Source and method

Base commit remains `88d96f34ba77eb8b676344049fe79f198e3f0ae3`. The implementation is still an uncommitted workspace. The initial source matched the preceding audited snapshot (`1e759cf0e453cff3ee215dfe4fe11f78b3f1f8ec17648b24d81c86e0ab0c15b8`). Baseline verify passed with 408 unit/API tests before this pass.

Final source digest: `02a8248d4a3a05097317548b5323c285a4cf6b74398bfc9c63f71ad89a8d72ac`.

`repeat-audit-source-manifest.json` records 165 source/test/configuration/contract/handoff files. Its digest is SHA-256 over the UTF-8 compact JSON files array with sorted object keys and entries in path order. Previous manifests and reports remain unchanged historical evidence.

Reviewed request admission and cancellation/recovery, tenant/owner controls, payment/dispatch guards, upload/AI boundaries, privacy traversal, transaction staging and per-action audit provenance. Added failure-case regressions before fixes, then ran focused and full checks. Tests use synthetic data and explicit local emulators; no production scans, real-data access, commits, pushes or deployment were performed.

## Findings and fixes

### RA-001 - Medium - request bodies had no total read deadline - CLOSED

`api/security/admission.py` limited bytes, chunks and concurrent requests but awaited receive indefinitely. Three regressions demonstrated stalled ordinary/SSE requests retaining slots and a slow stream of valid chunks avoiding a total deadline.

Fix: a single ten-second asyncio body deadline, not a per-chunk timer. Timeout returns the normal request-ID error envelope with status 408 and Connection: close, and finally releases the admission slot. Invalid/non-finite deadlines are rejected. The default is configurable through trusted middleware composition, capped at 60 seconds. No financial worker thread is canceled by this body-read deadline.

Verification: tests for ordinary and SSE paths, immediate subsequent admission, trickling chunks and invalid configuration pass. Existing size/IP/concurrency/disconnect/CORS tests remain enforced. Synthetic ASGI tests now use a real event loop so deadlines and cancellation are exercised. The OpenAPI snapshot documents 408. Ingress/header protections and production load testing remain separate release checks.

### RA-002 - High - tenant erasure could report completion while data remained - CLOSED

`api/repo/privacy_store.py` used document queries, which omit missing parent documents that still contain subcollections. It also deleted message documents without checking their descendants, and left fields on the tenant root document untouched.

Before fixes: three of four new emulator cases failed (orphaned messages and unknown deeper collections). A separate tenant-root assertion then failed in both parent-present/missing cases. All involved synthetic tenants.

Fix: bounded SDK list_documents enumeration includes missing documents. Message descendants are checked before deletion; unknown deeper collections preserve their ancestors and block completion with erasure_review for operator cleanup. The final document phase deletes tenant-root profile fields. The subordinate deny fence and requester-HMAC receipt remain accessible after parent deletion; another tenant is preserved. Enumeration calls use explicit five-second timeouts and no automatic retries, while existing resumable batches remain in place.

Verification: parent-present and missing-parent cleanup cases, unknown descendants beneath existing/missing messages, root-field removal and other-tenant preservation pass against Firestore. The full Auth/Storage/Firestore offboarding regressions also pass. This does not certify provider backup deletion or legal retention policy.

### RA-003 - Low - numeric order confirmation was coerced to true - CLOSED

`api/backend_http.py` used Literal[True], which accepted JSON 1 and 1.0. Two regressions reproduced acceptance. This was an input-contract gap, not a bypass of authentication or deterministic payment/dispatch guards.

Fix: a before-validator requires the literal Python boolean True produced by JSON true. Numbers, strings, false and null are rejected. Five negative cases pass; valid order workflows remain green.

### RA-004 - Medium - action hashes omitted their derived graph provenance - CLOSED

Follow-up to A-005: `CommerceService._audit` computed hashes, appended the event, then staged the action's graph nodes/edges. A new regression showed the saved hashes differed from the transaction-local changes immediately after that action.

Fix: stage the action's graph facts first, compute canonical before/after hashes, then append the immutable audit event. Graph records refer to event IDs rather than hashes, so this introduces no circular dependency. These hashes describe the action's staged changes at that point; they are not a blockchain or a cryptographic proof against privileged database administrators.

Verification: unit and memory/Firestore repository parity tests capture the persisted event and compare its hashes with the action's actual staged changes. Replay, job correlation, graph, ledger, stock and golden workflows remain green.

## Final executed checks

| Gate | Result | Evidence |
|---|---|---|
| Unit/API | 423 passed | repeat-audit-tests.log |
| Auth/Firestore/Storage integration suite | 67 passed; emulator script exit 0 | repeat-audit-tests.log |
| Ruff, format, strict mypy | Passed; 136 files checked by mypy | repeat-audit-lint.log |
| Reliability | 20 processes, eight passing cases each; 160 repeated executions | repeat-audit-reliability.log |
| Synthetic golden driver | Both runs passed; two verified/one held order and two simulated shipments | repeat-audit-golden.log |
| Deterministic backend evaluation | 60/60 passed; zero incorrect verifications within these fixtures | repeat-audit-eval.log |
| Installed dependency consistency | pip check passed | Executed in session |
| Dependency audit | Zero known advisory records | repeat-audit-dependencies.json |
| Offline source/security checks | Zero findings | repeat-audit-security.log |
| Gitleaks working tree and Git history | Both passed; redacted output | repeat-audit-security.log |
| Scanner integrity | Negative detection/redaction test passed within unit suite | test_security_gate_integrity.py |
| OpenAPI | 56 paths, snapshot and bearer/error contracts passed | test_contract_static.py |

The existing Starlette/httpx deprecation warning remains non-failing. No mandatory tests were skipped, no scanners were suppressed and no dependency exemptions were added in this pass. The original finding regressions also continue to pass. The final source snapshot was rechecked after writing the evidence.

## Remaining boundary

No unresolved implementation finding from this pass remains. Production readiness still needs independent review, frontend/real AI acceptance, deployed IAM/signer and provider validation, ingress/capacity tests, container/remote CI checks, indexed larger-tenant maintenance and privacy/backup/restore/rollback drills. The backend retains the documented bounded-data limits and explicit simulations. See `api/BACKEND_HANDOFF.md` for the current integration contract. Passing this audit does not guarantee that no undiscovered issue exists.
