# Documents versus actual project: missing-work audit

Latest implementation update: see evidence/tasks/deadline-implementation.md.
Privacy/staff UI and fresh-owner membership routes, connected synthetic setup and
both workbenches, broader runner/CI and operator benchmark/load entry points now
exist. Earlier source-gap descriptions are the audit baseline, not current absence.
Connected/live/AA/independent/release acceptance is still pending. Strict FR counts
remain46S/4P/0O; source is not release approval. Latest contracts72routes/84schemas.


Inspection: 04 December 2026, 06:55 PM PKT
Workspace: D:\SellerOS, main, HEAD88d96f34ba77eb8b676344049fe79f198e3f0ae3 plus
substantial uncommitted/untracked implementation. This audits working files, not
just HEAD and not a deployed immutable artifact. No product code, tests, gates,
specifications or task statuses changed. No runtime suites rerun this audit;
previous test counts are historical named-scope evidence, not fresh acceptance.
This is the implementing agent's review, not the required independent signoff.

## What is present

Source contains catalog/variants, transactional inventory/reservations/expiry,
multilingual sales and explicit confirmation, receipt/image/text/voice adapters,
merchant CSV/confirmed-message ingestion, deterministic R1-R9 reconciliation,
duplicate evidence checks, allocation conservation, holds/reinvestigation,
owner reconsideration, human approvals, simulated dispatch, evidence graph,
customer context/takeover, code-owned reports, Copilot, audit/activity, Firebase
auth/tenant isolation, web and native clients. These are not all release-tested.

The strict matrix still matches all50 unique PRD FR IDs exactly:46source-present,
4partial. This is not92% release completion. Reading the other documents reveals
additional architecture, UX, evaluation, CI, privacy and operational obligations
that a feature count does not capture.

## Missing or partial implementation

| Gap | Requirement and actual evidence | Remaining work |
|---|---|---|
| Complete connected golden/V1-V5 experience | MVP sections1/3 and PRD8 require real persisted chat-to-order/receipt/investigation/approval flow. project.py e2e-golden calls api.demo twice; api/demo.py supplies fields directly. seed_demo.py/demo_variants.py use fresh memory and recorded observations. services/simulator.py launches chats only and explicitly says receipt variants are fixture-driver supplied. | Connected fixture setup and complete browser/API acceptance including simultaneous customers, receipt extraction, holds, drafts, curveball, allocation, approval and simulated dispatch. Existing seed CLI does not populate UI/Firestore. |
| Full four-agent architecture | ARCHITECTURE2 describes each of Sales/Investigator/Ops/Copilot as Gemini function-calling loops. llm/copilot_tools.py is bounded read-only two-turn flow; gateway.py Sales/receipt calls are fixed extraction functions; services/job_handlers.py investigation is deterministic reconciliation; fulfillment is guarded service workflow. | Either implement the remaining specified bounded orchestration or explicitly approve narrower architecture/scope. Function extraction alone is not four autonomous adaptive loops. Do not put payment decisions/money/status authority in a model. |
| WhatsApp sandbox integration | FR8.3 is OPTIONAL. adapters/whatsapp.py exists default off but no public webhook or durable production outbox wiring. | Reviewed signed callback auth exception, human-approved outbox binding, controlled sandbox configuration and acceptance. Existing SEC10 Firebase-only route rule conflicts with unauthenticated provider callbacks; no unsafe route should be added. |
| Amount-tolerance setting | FR9.3 lists amount and time tolerances; exact-amount allocation policy currently retained. | Resolve specification conflict with exact merchant coverage before exposing/using amount tolerance. Do not bypass verification or add a misleading inactive setting. |
| Complete Urdu/RTL experience | FR10.1/UI_UX require bilingual usable UI. Shared671-key dictionary, translated text/attributes and bilingual narration exist. | Remaining dynamic errors/help/status strings plus translation and full RTL/manual usability review. Dictionary existence does not establish complete language coverage. |
| Accessibility tooling and acceptance | FR10.3/UI_UX/QA require AA basics, keyboard, labels, contrast and touch. web/e2e/a11y.spec.ts exists; axe-core absent from package manifest and node_modules. | Install and lock axe dependency, execute all four EN/Urdu desktop/mobile cases, fix violations, test keyboard/focus/touch and screen reader use. Four collected cases are not four passes. |
| Privacy controls in the web product | SECURITY35/36 and PRIVACY require export/deletion/retention and notice. privacy_http.py/services/privacy.py implement scoped owner APIs and recent identity; native settings uses privacy policy methods. Web source has only generated PrivacyPolicy type, no privacy API callers. | Usable web retention/export/deletion controls and clear privacy notice; native retention exists but no export/erasure screen found. Preserve erasure gating until policy/restore review. Backend privacy is not absent. |
| Staff administration | Auth/membership/roles exist; member administration is referenced in SECURITY/API. OpenAPI inventory contains no membership-management route, and no client staff-management screen found. | Owner invite/remove/change-role flow or explicitly document administrator-managed membership for this release. This is broader account administration, not proof FR9.1 sign-in is absent. |
| Repository-wide verification and CI | AGENTS command contract and CI_CD require frontend/API parity and full merge gates. scripts/project.py lint/verify are backend-only; only .github/workflows/backend.yml exists. | Add web/native lock install/type/lint/tests/build, generated contract drift, browser/E2E/axe, Node24 setup, frontend dependency audit, runner/PLAN checks, SBOM/container scanning and reviewed artifact digest gates. Existing backend CI does run emulator tests, synthetic eval, dependency audit and repeated concurrency tests. |

## Required verification/evidence not established

| Area | Current evidence | Missing acceptance |
|---|---|---|
| Real AI quality | AI_EXTRACTION_RESULTS.json says complete=false, evaluated_cases=0/32, measured_model_accuracy=false, placeholder model/run ID. eval corpus has no human voice recordings; chat expected fields cover items/payment mode/language/uncertainty, not price/address. | Actual budget-authorized synthetic live receipt/chat/photo/voice/tamper runs and full order extraction scoring. Deterministic60/60 does not measure Gemini. |
| Current full regression and persistence | Previous targeted415, web81+9, native48, memory5 and fixture cases passed in named scopes. Full verify/HTTP/emulator/Firestore have documented socket/startup blockers. | Complete current canonical and Firebase/Auth/Storage/Firestore/API/tenant/rules run, then connected browser golden, failures/recovery and new code branch coverage. Historical integration passes do not certify this changed tree. |
| Performance and recovery | project.py reliability repeats selected concurrency/lease tests20times. | RELIABILITY target20sellers,5req/sec10min,p95<1s,<1%5xx, agent latency and restart/outage recovery in real API environment; backup/restore and rollback drills. Repeated unit concurrency is not load testing. |
| Current dependency/security review | Backend workflow audits dependencies and secret scans passed historically. evidence/backend-dependency-audit.json refers to Pillow12.3.0 while current lock pins13.0.0: stale report cannot establish current vulnerability state. | Fresh current backend/web/native audits, container/SBOM scans and independent commit/artifact-bound security review. No claim the stale Pillow findings remain in current code; no claim current dependencies are clean. |
| Privacy/real users | Redaction/encryption/export/re-auth/retention and erasure source exist. Legacy reply migration only planned; erasure operationally gated. SECURITY default180days differs from PRIVACY proposed evidence30/chat90/audit180 and backend defaults30/90. | Approved consistent retention policy, reviewed legacy migration, backups/derived data deletion/restore evidence, provider settings, consent and data notice. No migration or real-user rollout performed. |
| Usability/device | Source responsive/RTL/voice/TTS paths exist, previous UI unit checks pass. | Human seller usability findings; current APK/native device validation, microphone/audio/Urdu voice behavior, actual narrow-screen/RTL/slow/offline/error acceptance. |
| Independent documents and signoff | docs contains no PILOT.md or SECURITY_REVIEW.md; no current final release review evidence found. OPERATIONS owner/backup contact remainsTBD. | Independent review, owner/backup contacts, alert tests, rollback record; 2-3 seller pilot/consent/time saved where possible. Do not count implementing-agent self-review as independent approval. |
| Submission/package | CREDITS says vouchers exhausted and eligibility unresolved. Current tree mostly untracked; old deployment preparation/history is not proof latest code is live. | Actual registration/credit proof or organizer-approved alternative, reviewed source/public repo readiness, current backend/database/deployed smoke, five-minute recorded demo+fallback/video, submission confirmation. No external status verified in this audit. |

## What is intentionally simulated or out of scope

Real bank/wallet API integrations are explicitly post-hackathon in MVP5. Real
courier integration is not required: clearly labeled simulation is permitted.
Real WhatsApp is optional; Instagram production integration is not a mandatory
implemented adapter requirement here. Neither should displace the complete
connected synthetic golden path and mandatory security/demo gates. Real refunds,
credit scoring and multi-currency are also not required for this build.

## Recommended order for the deadline

1. Prove the current connected golden path in one actual environment with synthetic
   data, a functioning worker and real persistence; fix any observed failures.
2. Measure synthetic live Gemini extraction, complete browser/tenant/security
   checks and accessibility; preserve all deterministic payment/dispatch guards.
3. Make CI cover the actual full project; obtain an independent review tied to
   exact source/artifact and record current dependency scan results.
4. Record a truthful demo/fallback/video and resolve submission eligibility and
   current deployed/public-repo evidence with the human owner.
5. Complete remaining locale/privacy/staff UX and optional provider wiring within
   the approved release scope. Production/pilot requires separate privacy/ops gates.

## Audit method and limitations

Read all29 current docs files, required AGENTS/LOOP/progress/backlog/handoff order,
current strict matrix and task evidence. Inspected OpenAPI69paths, package and
backend lockfiles, sole CI workflow, project command implementation, model gateway/
production handler composition, simulator/golden driver, privacy HTTP/domain/
services, web/native privacy callers and evaluation corpus/report metadata.
Small inspection assertions revalidated50 unique FR IDs with exact PRD match and
axe absence. No external services were queried; no cloud/account/real credentials,
process starts/restarts, resets, commits, pushes or deployments. No application
source changed and no tests rerun; findings distinguish missing source from
unverified behavior. Previous findings are not automatically current failures.
