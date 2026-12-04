# SellerOS backend implementation review

Date: 2 December 2026 (PKT). Result: **functional baseline passed; release blocked**.
This is an implementation-agent self-review, not independent reviewer approval.
No production credentials, cloud deployment or real customer data were used.
Application code and backlog were unchanged during this audit.

## Subject and evidence

Base Git commit: `88d96f34ba77eb8b676344049fe79f198e3f0ae3`.
The backend is currently uncommitted/untracked, so that commit does not contain
the implementation being reviewed. The actual subject is the local source tree:

`537633ebf78abe0f2779be0f13e52d9c5782eb82bea11545f23840968d70afdf`

Exact per-file hashes: `backend-source-manifest.json` in this directory. Any code
or dependency changes require a new manifest and retests.

The developer supplied the full terminal execution: **368 unit/API tests passed**
in 16.34 seconds and **56 Firebase emulator integration tests passed** in 59.64
seconds, script exit 0. The known Starlette/httpx deprecation warning remained.
This review relies on that reported full run; the agent did not independently
rerun the entire HTTP/emulator suite inside its constrained runtime.

Additional executed checks:

- `python scripts/project.py dependency-audit`: failed; 42 advisory records for
  Pillow 12.3.0. A second run saved `../backend-dependency-audit.json` using an
  explicit workspace cache. These are advisory records, not necessarily 42
  distinct underlying flaws or 42 exploitable SellerOS paths.
- `python scripts/project.py reliability`: 103 selected cases passed, 817
  deselected. The repetition gap below prevents a complete 20-run claim.
- `python -m pytest api/tests/domain -k concurrent --count=20 --collect-only -q`:
  collected only one selected unittest case, not twenty instances.
- `python -m evidence.audit.reproduce_backend_findings`: reproduced both the
  missing sender-confidence acceptance and the shared-admission starvation below.
  The script is synthetic, memory-only and contains no payload targeting external
  services. Its admission probe drives suspended coroutines without sockets.

## Open findings

### A-001 — High: pinned image dependency fails the security gate

Source: `api/pyproject.toml:5`, `api/requirements.lock`, image validation service.

The installed/pinned Pillow version is 12.3.0. Pip-audit reports vulnerable
advisory records and lists 13.0.0 as the fix version. Pillow is used to parse
untrusted image uploads. The MIME/format allowlist, size caps and metadata
stripping reduce exposure, but do not constitute a patched image decoder.
Not every reported advisory is reachable: for example, SellerOS does not offer
Pillow PDF append operations. Reachability must be assessed per advisory rather
than claiming every scanner entry is an exploit in this application.

Upstream sources checked:
- https://github.com/python-pillow/Pillow/blob/main/docs/releasenotes/13.0.0.rst
- https://github.com/advisories/GHSA-p4wg-p73j-c528

Remediation: review the release notes, upgrade the direct pin and regenerate the
constraints with an available patched build. Rerun image validation, metadata/
hash, duplicate detection, receipt intake, Storage emulator and full regressions.
Rerun dependency auditing and triage any remaining records. Do not suppress the
advisories merely to make CI green. Status: **OPEN / release blocker**.

### A-002 — Medium: sender value can influence R9 without its field confidence

Source: `api/ai_contracts.py:16`, `:35`, `:50`; R9 reconciliation path.

The schema requires confidence entries for reference, amount and timestamp, but
not sender when `sender_last4` is present. The advisory threshold takes the
minimum of supplied entries. Therefore an omitted sender confidence is treated
as if it introduced no uncertainty.

Reproduction output:

```json
{"sender_confidence_present": false, "advisory_hold": false,
 "resolved_payment_status": "VERIFIED"}
```

The fixture creates two orders sharing a receipt/reference. The second extracted
claim supplies the matching sender last four digits, omits sender confidence and
is selected by R9. This demonstrates a schema/provenance gate gap; it is not a
claim that a real bank payment was stolen or that the fixture establishes actual
false-payment ground truth. It violates the required per-field confidence
contract for a field used to distinguish conflicting claims.

Remediation: require valid sender confidence whenever sender evidence is supplied,
or explicitly hold claims whose decision-relevant field confidence is absent.
Persist the field provenance needed for review. Add tests for missing, low and
high sender confidence in duplicate resolution. Human-reviewed corrections need
an explicit documented provenance policy. Status: **OPEN**.

### A-003 — Medium: long-lived streams share all ordinary request slots

Source: `api/security/admission.py:17`, `:40`; `api/activity_http.py`.

All HTTP requests share a 32-slot process-wide admission counter. A stream keeps
its slot until its response closes. The instrumented ASGI reproduction suspended
32 downstream stream handlers and an unrelated `/health` request returned 503.
This is a mechanism-level reproduction, not a measured multi-user network load
test. Thirty-two streams are below the configured per-user read quota, so the
ordinary quota is not a sufficient protection against this pattern.

Impact: one permitted caller can consume the process's entire admission capacity
for the stream duration and affect other tenants and liveness traffic.
Remediation: bound stream concurrency per user/tenant and process, reserve
capacity for ordinary HTTP requests, and establish an appropriate health-check
admission policy. Test a stream flood while unrelated authenticated requests
continue to succeed; retain limits on ordinary requests. Status: **OPEN**.

### A-004 — Medium: the concurrency repetition gate overstates its coverage

Source: `scripts/project.py:130`; `api/tests/domain/test_commerce.py`.

The reliability command passes `--count=20`, but a selected concurrency test is a
`unittest.TestCase` method. Collection produced one selected instance. The command
does exercise repeated pytest-style cases and returned 103 passes, but that
does not prove every selected concurrency scenario ran twenty times.

Remediation: repeat the entire selected test command twenty times, or convert
the affected cases to reliably parametrized pytest tests. Add a runner integrity
check that counts executions. Report repeated scenario runs separately from
staging throughput/p95, which has not been measured. Status: **OPEN**.

### A-005 — Medium: audit entries lack required correlation and state hashes

Source: `api/domain/models.py:261`; `CommerceService._audit`.

Entries contain event ID, actor, action, target, timestamp and sequence, but no
request/run correlation identifier or before/after state hashes. Append-only
behavior is covered, but the additional SEC-29 traceability fields are not built.

Remediation: propagate a generated request/job correlation identifier and hashes
of canonical relevant before/after state through transaction-safe audit staging.
Keep private payloads out of audit fields. Test atomic rollback, replays and
correlation through queued work. Status: **OPEN**.

## Requirement assessment

| Requirement | Review result | Evidence / limitation |
|---|---|---|
| INV-1 deterministic payment decisions | PASS for exercised backend decision paths | Reconciliation, independent ledger gates, payment tests; AI tool runtime remains unbuilt |
| INV-2 merchant proof plus committed allocation | PASS for exercised paths | Payment/ledger tests, graph/integration cases and synthetic golden fixture |
| INV-3 current human approval before dispatch | PASS for exercised paths | Domain dispatch guard, stale evidence/approval tests and real Auth boundary cases |
| INV-4 untrusted model data | PARTIAL | Strict extraction schema, fixed job kinds and no arbitrary status setter; A-002; actual AI gateway/prompts/allowlists not integrated |
| INV-5 tenant scope | PASS for exercised API/repository paths | Membership inside scoped transactions; full reported Auth/Firestore tests; not a proof against all possible future adapters |
| INV-6 honest simulation | PASS for implemented routes | Explicit simulator/courier labels and demo flags |
| INV-7 secret controls | NOT VERIFIED in full | Offline scan previously clean; gitleaks CLI absent, full-history/working-tree scanner gates not passed |
| INV-8 / SEC-29 audit | PARTIAL | Append-only application records; A-005 missing correlation and hashes |
| Upload validation / private access | PARTIAL | Format/magic/size/EXIF/hash tests pass; A-001 dependency gate fails; actual cloud IAM/signing not exercised |
| Allocation, reservation and worker fencing | PASS for exercised tests | Reported integration suite and targeted robustness tests; no production load guarantee |
| Bounded requests and reporting | PARTIAL | Explicit body/query/graph limits; A-003 stream isolation gap; reporting/evidence scan limits documented |
| Twenty-run stress gate | FAIL | A-004 |
| Dependency security gate | FAIL | A-001 |
| Complete API/PRD backend coverage | NOT BUILT in full | Handoff documents remaining product photos/variants, encrypted contacts/profiles, retention/deletion, optional audio and graph backfill |
| AI budgets, hard model timeouts and circuit breaker | NOT BUILT | Extractor is an injected protocol; current handler calls it synchronously and relies on future gateway bounds. Lease fencing prevents late commits, but does not cancel a blocking model call |
| Production execution / operations | NOT VERIFIED | Factory and container are blueprints; production worker transport, IAM, signing, staging smoke, restore and rollback not demonstrated |
| Full frontend/AI golden path and extraction evaluation | NOT BUILT / outside this backend check | Backend fixture driver and 60 rule/ledger cases are not model extraction or browser evaluation |

## Remediation and retest order

1. Address A-001 and rerun decoder/storage/receipt tests and dependency scanning.
2. Close A-002 with decision-relevant confidence regression cases.
3. Add stream isolation/capacity regressions for A-003.
4. Repair the repetition runner and prove twenty executions of each required
   concurrency scenario; measure staging capacity separately.
5. Complete audit correlation/state hashes and their transactional tests.
6. Run gitleaks working-tree and history scans, the complete functional suites,
   golden/evaluation checks and a fresh source manifest.
7. Obtain independent review of the reviewed commit and remaining release gates.

The 424 reported functional tests are a useful baseline. They do not clear these
findings, complete unbuilt scope or authorize a production release.
