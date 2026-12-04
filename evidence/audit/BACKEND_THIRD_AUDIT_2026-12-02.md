# SellerOS backend third audit

Date: 2 December 2026 (PKT). Scope: resume the requested repeat audit, finish the interrupted storage fix, and verify the updated backend.

**Result: five finding groups addressed in the supported local integration scope; final automated gates passed.** This is an implementation-agent self-review. It is not independent approval, a production deployment, or a guarantee of no undiscovered defects.

## Exact subject and evidence

Base commit remains `88d96f34ba77eb8b676344049fe79f198e3f0ae3`; backend changes are still uncommitted. The starting source matched the preceding audit manifest (`02a8248d4a3a05097317548b5323c285a4cf6b74398bfc9c63f71ad89a8d72ac`), and baseline verify passed with 423 unit/API cases and clean source/secret checks.

Final source digest: `ce22ceccce5360295219072a25242f0d2e0fb7f7e84df5e3ff15ed6c128f6002`. Exact hashes of 168 source, test, configuration, contract and handoff files are in `third-audit-source-manifest.json`. Digest algorithm: SHA-256 of the UTF-8 compact JSON files array, sorted object keys and entries in path order. Earlier manifests/reports remain historical snapshots.

All tests use synthetic identities/content and explicit loopback Firebase emulators. No real customer data, production credentials, deployment, commits or pushes were used. The local connection interrupted this pass after two emulator failures; those cases were resolved after reconnection and are included in the passing final full suite.

## Findings and fixes

| Finding | Reproduction and impact | Fix and final evidence |
|---|---|---|
| TA-001 High: delayed upload could undo media retention | A pending image/voice upload paused after reading metadata. Retention removed its object/metadata, then the delayed create recreated private bytes before finalization failed. Both unit interleavings failed before the fix. | Retention atomically replaces live content with an opaque zero-byte creation barrier before removing metadata. Pending create-only uploads cannot restore bytes over that marker. Image and voice race regressions pass with memory and real Storage/Firestore emulator adapters; mock cloud contract verifies overwrite with empty content, not deletion. |
| TA-002 Medium: expired work with no handler occupied capacity indefinitely | Worker skipped absent handlers even after the job deadline, leaving queued work and queue count unchanged. | Live unconfigured work still stays queued without consuming attempts; overdue queued/running work is passed through lease expiry to a failed terminal state and releases capacity. Regression confirms both behaviors. |
| TA-003 Medium: transient storage failures became permanent job failures | A handler raising storage_unavailable settled as handler_rejected instead of entering bounded retry. | Add this specific transient code to the existing retry classification. Recovery succeeds on the second attempt; invalid_storage remains a failure. Existing three-attempt, deadline, fencing and ambiguous-delivery controls remain unchanged. |
| TA-004 Medium: conversation-linked orders still had incomplete action hashes | The prior graph fix covered action provenance, but confirm_order added conversation links after its audit hash. A transaction-end comparison reproduced the mismatch. | Stage conversation graph links before the order audit. Unit and memory/Firestore tests compare saved hashes with the delta after the complete transaction callback, with and without a conversation. |
| TA-005 Medium: emulator did not enforce create-only storage behavior | Despite if_generation_match=0, the emulator overwrote an existing zero-byte marker in both media race cases. Installed emulator storage code did not implement the expected precondition. | The local adapter serializes writes across in-process instances and explicitly compares existing size/content before accepting a replay or rejecting a conflict. Same-content retry, equal-length different-content rejection and retirement tests pass. Production keeps server-side GCS preconditions. This mitigation supports one local API process; distributed emulator writers are unsupported without shared coordination. |

The initial six new unit scenarios had five failures and one passing integrity-rejection control. The first memory/emulator integration run after adding retirement barriers had two failures and ten passes, exposing TA-005. After the adapter correction those twelve focused cases passed, and the expanded full suite below passed. No failing case was removed or changed to expect the unsafe behavior.

## Retention and offboarding boundaries

Routine retention now erases the live image/audio payload by replacing it with a zero-byte object. Its opaque path remains as a creation barrier until tenant offboarding removes storage objects. The plan deletes metadata after retirement succeeds and resumes safely after a storage failure. No external storage operation was moved into a retryable database transaction.

This does not certify deletion of noncurrent object generations, soft-deleted copies, provider backups or model-provider inputs. Those policies require deployment/legal review. Routine marker protection also does not certify full-tenant offboarding against arbitrarily suspended/distributed writers after its drain window. **Keep production erasure disabled until writer quiescence and the deployed end-to-end erasure/restore drill are verified.** This is a remaining production release requirement, not evidence of a tested production erasure system.

## Final executed gates

| Gate | Result | Artifact |
|---|---|---|
| Unit/API suite | 431 passed | third-audit-tests.log |
| Auth/Firestore/Storage integration suite | 77 passed; emulator script exit 0 | third-audit-tests.log |
| Ruff, formatting and strict mypy | Passed; 139 files checked by mypy | third-audit-lint.log |
| Reliability | Twenty processes, eight passing concurrency/lease/fence cases each | third-audit-reliability.log |
| Synthetic backend golden | Both runs passed; two verified/one held order and two simulated shipments | third-audit-golden.log |
| Backend rules/ledger evaluation | 60/60 passed; zero incorrect verifications within these fixtures | third-audit-eval.log |
| Dependency consistency | pip check passed | Executed in session |
| Dependency vulnerability scan | Zero known advisory records | third-audit-dependencies.json |
| Offline checks and Gitleaks tree/history | Zero findings/leaks | third-audit-security.log |
| Secret-scanner integrity | Negative detection/redaction test passed within unit suite | test_security_gate_integrity.py |
| OpenAPI security/drift | Existing 56-path snapshot passed | test_contract_static.py |

The existing Starlette/httpx deprecation warning remains non-failing. No tests were skipped to hide the failures, no scanner suppressions were added and no dependencies changed in this pass. The final source snapshot was verified against the saved manifest after evidence generation.

## Handoff

Current behavior and limits are documented in `api/BACKEND_HANDOFF.md`. Real AI/frontend acceptance, real provider/courier integration, distributed capacity and ingress testing, cloud IAM/signer checks, container/remote CI execution, privacy policy and operational drills, and independent review remain outside this local verification. The source is ready for the next teammate integration/review step within these limits.
