# Deadline implementation batch - 4 December 2026

Updated: 04 December 2026, 07:36 PM PKT

User explicitly assigned all document-audit gaps and asked for broad checks at the
end, with a deadline within2hours. Implemented one combined source batch, then ran
combined checks and repaired observed failures. Preserved all existing untracked/
uncommitted work. No subagents, reset/clean, process restart, commits/push/deploy,
cloud resources, real credentials, real external sends or migration. Existing user
client takeover remains authoritative. Protected specs and task status unchanged.
This is not an all-PRD completion, independent review or release certification.

## Implemented

### Staff membership management

- api/domain/models.py Membership, tenant snapshot and strict version/role rules.
- api/repo/base.py, memory.py, firestore.py, codec.py: bounded member reads,
  versioned tombstones/grants, transaction rollback, legacy bootstrap compatibility,
  replay serialization and state hashes. Memory roles no longer require writes to
  an external map inside a business transaction; member overrides commit with data.
- api/services/membership.py: owner-only, human-only, version-checked/idempotent
  staff grants and revocations with append-only audit. Existing owners/self cannot
  be modified; owner transfer/promotion is not exposed. Revoked staff lose normal
  server access through existing membership checks; revoked records keep versions.
- api/membership_http.py: fresh Firebase identity plus server owner membership;
  GET members with pagination and PUT memberUID. It grants access to an existing
  UID; no account creation, email invitation, owner transfer or outside message.
- Web/native Settings membership list, explicit existing-UID grant confirmation,
  revoke/restore and pagination. Preview writes disabled; server rechecks roles.
- Added authorization, stale/replay, owner protection, rollback and codec tests.

### Privacy product controls

Web AccountControls and native AccountControls add a plain privacy notice,
password-based fresh identity confirmation, paged private export/download or
user-controlled share sheet, and explicit resumable gated erasure. Web now has
retention policy load/edit controls; native existing retention remains. The recent
owner, role, erasure-enabled fence and typed version checks stay on the server.
There is no automatic destructive activation or unattended deletion. Export is
explicitly one collection/page; no misleading full-export success. Account controls
remount on seller/user/mode change, immediately discarding private response state.
Passwords are cleared before the async reauthentication call, never persisted.
The notice identifies prototype/synthetic scope; it is not approved legal policy.

### Connected synthetic demo source

api/services/connected_demo.py and POST /simulator/prepare create additive synthetic
catalog, confirmed merchant rows, encrypted fictional profiles, conversations and
initial quote jobs in the authenticated, explicitly enabled synthetic workspace.
Owner/human/flag checks run first. No order, payment verification, allocation or
dispatch approval is fabricated. Stable request keys and an intent fingerprint
bind all setup parameters before other writes: key reuse with a different payload
fails before adding another dataset. Normal writes are audited and idempotent;
old data is not reset or cleared. V4 withholds first merchant row until explicit
late import; V2/V3 amount differs; V3 visually pasted amount; V5 contains malicious
text in chat and actual synthetic receipt pixels (no live-model pass claimed).

Both Settings workbenches display actual queued worker results, allow explicit
customer quote confirmation, submit synthetic PNG receipts through normal private
upload/extraction endpoints, show order state and link to normal evidence/approval/
simulated-dispatch screens. They do not mark success because a setup ran. A real
configured worker/persistence/auth environment is still necessary. Human sender
curveball review and independent dispatch approval remain separate normal actions.
New72routes/84schemas generated. API clients expose the new methods.

A final fixture check found unrelated images at dHash distance6 (too near the
maximum configurable duplicate threshold8). Added a failing separation assertion,
then changed only visibly synthetic fixture artwork with complementary document
patterns, preserving identical shared Ali/Sara receipt bytes. The separation
regression now passes; duplicate-detection service/settings were NOT weakened.

### Localization

Added74 Urdu translations for privacy/staff/demo flows; runtime dictionary745keys.
Remaining application-wide dynamic copy, professional translation and actual
RTL/voice/device acceptance still prevent full FR10.1 completion.

### Verification/CI/operator entry points

- project.py lint checks backend plus web/native types/lint; unit/verify now also
  execute web/native unit suites instead of silently checking only backend code.
- Existing backend CI gains pinned Node24 setup and locked client installation.
- New full-project workflow builds/checks clients, preview/browser/axe, current
  npm audits, web/native SBOM, non-pushed API image, high/critical container scan,
  image identity and container SBOM; pinned artifact action preserves sanitized
  SBOM/build identity outputs. No workflow was run or deployment created. Required
  branch protection, independent workflow review and connected CI fixture remain.
- Dedicated fail-closed connected Playwright golden test covers real persisted
  setup/worker quote/order/private receipt flow, duplicates, dispatch denial,
  draft approval, explicit human sender review and simulated shipping. It requires
  a running local isolated synthetic account/API/worker and fails when unconfigured.
  It is separate from Vitest and ordinary preview E2E. Source collected ONE case;
  it was NOT executed. No connected-browser acceptance pass claimed.
- scripts/run_extraction_benchmark.py: explicit human --allow-live/project/model/
  max-calls gate, bounded existing Gemini gateway in audited fenced synthetic
  memory jobs; expected labels never enter model input. Actual predictions and
  paged audit/scorer outputs only on operator execution. NOT run; existing0/32
  measured-model report is unchanged. Human voice cases/full price/address corpus
  and actual provider evaluation still missing.
- scripts/load_acceptance.py: explicitly confirmed local synthetic, read-only,
  bounded interactive-token load runner. No token logs or credential discovery.
 10minute/5RPS/20worker-cap local read test is narrower than20distinct seller
  tenants/mutating staging load; report explicitly says full reliability gate=false.
  NOT run. --help exits successfully without reading credentials/network.
- New FINAL_LOCAL_RUN guide and explicitly unsigned SECURITY_REVIEW/PILOT records.
  Templates do not fabricate signoff, consent, real metrics or eligibility.

## Combined observed results

Scopes overlap: do not add them or reuse previous415 as a fresh total.

| Check | Actual result |
|---|---|
| Combined backend payments/approval/ledger/Gemini/audit/membership/setup/contracts/Firestore-unit suite |119passed, exit0; .local/deadline-backend.log. Before final additive idempotency/artwork assertions; final relevant subset below. |
| Final membership/setup/static-contract subset |17passed, exit0 after HTTP-key binding and receipt-distance assertion. No actual cloud model. |
| Memory sales-context integration |5passed/5Firestore deselected, exit0. |
| Canonical project.py lint expanded to both clients |Exit0: Ruff clean238files formatted, mypy220source files; web/native types/lint passed. Preceded final fixture-only changes. |
| Web verify final |81UI/19files+9core, schema/types/lint/build passed, exit0; bundle~666kB warning. .local/deadline-web-verify.log. |
| Native verify |48tests/13suites+types/lint passed, exit0; one array-style warning subsequently fixed, then types/lint reran clean. .local/deadline-native-verify.log. |
| Synthetic deterministic eval |60/60, incorrect verifications0, duplicate precision/recall1.0, exit0; not Gemini accuracy. |
| seed_demo.py --scenario all |Allsix isolated-memory recorded/fake scenarios passed, exit0; does not populate connected UI. |
| Security |Offline0findings; directory/history gitleaks no leaks, exit0 at19:32PKT; precedes last fixture-only artwork/assertion and CI artifact-output edits. .local/deadline-security.log. Not an independent/current external dependency audit. |
| CLI source |Ruff clean and both new runners --help exit0 only; no actual benchmark/load/credential call. |
| Browser collection |Dedicated connected1case + axe4cases collect successfully. Collection is NOT execution/pass. |
| axe dependency install attempt |Official registry ENOTFOUND; no package installed/lock entry, no AA pass. |
| Full verify/HTTP/Firestore/browser/model/device/newAPK/staging/release |NOT passed or established by this batch. Known local socket/emulator blockers remain; no missing results treated as passes. |

Observed/fixed during combined checks: strict undefined array indexes, missing
unnecessary expo-crypto import, test fixture repo protocol typing, native synchronous
state-reset effects (replaced with keyed remounts, not lint suppression), and
Playwright being incorrectly collected by Vitest. Dedicated Playwright integration
is excluded from Vitest just like existing e2e; no browser test was skipped or
counted as a unit pass. Source test and separate command remain mandatory for
actual connected acceptance.

## Still incomplete / genuine boundaries

Full four adaptive agent loops remain narrower than ARCHITECTURE describes; no
contrived model authority or fake agent steps added. WhatsApp public callback auth
exception/outbox integration remains unresolved and adapter off. Amount tolerance
still conflicts with exact merchant allocation and remains a SPEC-QUESTION.
Axe download and AA/browser/live Gemini/device acceptance need a functioning
operator environment. Privacy/legacy retention/restore/provider consent approval,
sustained multi-tenant load, independent security/release review, current APK,
current deployment smoke, registration/credits eligibility/public repo/video and
submission confirmation remain unestablished. User prohibits deployment/commit/
push; no external success is claimed. Strict PRD source matrix stays46S/4P/0O,
not92% release completion. Finish current concrete checks/review before expanding
optional architecture/provider scope under deadline.
