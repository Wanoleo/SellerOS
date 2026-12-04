# Current SellerOS work - 4 December 2026

## Assignment and ownership

User requested all remaining full-feature work and repeated PRD recheck, then
explicitly approved **Take over client work now**. Codex owns backend/web/native/
shared/contracts; previous Antigravity-exclusive split is historical. Preserve its
existing work and all uncommitted files. No subagents, commit/push/deploy/reset,
process restart, credentials or cloud writes. Keep this exact D:\SellerOS worktree:
most source is untracked. Account switching is manual; no background work implied.

## Latest submission continuation status

Current source now has391 additional translations (shared dictionary),412 static
text nodes across63 files and123 attribute/hook edits, plus bilingual activity
narration. Web verify81 UI+9core/build and native48 tests/type/lint passed. Backend
named suite415 passed. Structured audit projections passed85 focused cases.
WhatsApp default-off sandbox adapter source and signature/approval/transport tests
exist; not wired to production outbox or public webhook, no real accounts connected.
Axe suite collects4 EN/Urdu desktop/mobile tests but cannot run without axe-core;
registry unavailable and offline cache empty. User was asked asynchronously to
install axe-core from their normal terminal; no answer/install observed yet.

Recorded-fixture V1-V5 runner exposed a real stability bug: a losing claim's R7/R5
reinvestigation re-held a previously valid R9 winner. Regression failed first.
PaymentService now preserves ONLY an already verified unique sender-backed winner
with confirmed merchant evidence and exact committed allocation, without relaxing
new-verification R9 gates. New ambiguous evidence still invalidates it.33 focused
payment/demo tests passed; golden and V1-V5 seed CLI all passed. V1 receipt jobs
settle sequentially to avoid deliberately superseded task versions; this is not
proof of simultaneous model/browser/load acceptance. CLI uses fresh owned memory
only, no persistent reset. reset_demo.py was created but NOT executed.

Remaining to collect: final lint, supplemental transport checks, eval/golden,
memory integration and security. Latest source69 routes/81 schemas. No full
backend/HTTP/Firestore/browser/AA/model/device/release pass. No new deployment,
commits/pushes, credentials, resources, reset of existing state, or subagents.

## Earlier in-progress notes

Latest user: implement everything in PRD urgently; use Gemini. Gemini already backs
Seller Copilot, and Sales/receipt observations now also use fixed allowlisted
Gemini function calls when the transport supports them (fake structured transports
remain compatible). Tool request/return/denial is audited; untrusted text cannot
choose another tool/kind/tenant. New negatives first failed, then34 focused cases
passed. New structured audit input/output projections contain only role/execution,
request fingerprint, record kind/version and status enums, never PII or money.
New projection tests first failed on missing types, then85 related cases passed.
Public schemas regenerated:69 routes/81 schema types. Client rendering in progress.

Added391 Urdu translations, shared652-key dictionary, translated412 static text
nodes across63 client files and123 attribute/hook edits. Original261-key dictionary
preserved. English web verify81+9/build passed after first translation pass. Native
hit a shared-module Babel resolution issue (fixed via named JSON import), then a
standalone display component needing an optional text-copy context (fix pending
verification). These failures are NOT passes. Latest source has not completed all
combined gates. Pending source: demo variants, optional sandbox adapter and a11y
acceptance scaffolding; existing browser/emulator/model/device constraints remain.
No deploy, commits, pushes, resets, credentials, cloud writes or subagents.

## Previous completed batch

Read evidence/tasks/remaining-features-implementation.md, then prior
fast-feature-implementation.md for the larger receipt/advisory/policy feature batch.
- Added bounded Copilot Vertex function-call flow: fixed read_business_report then
  finish_report, two turns, conservative8000-byte budget, cooperative time checks,
  durable per-job/per-seller quotas, fenced tenant/report reads and audit steps.
  No model-owned answers, totals, payment/order statuses or writes. Only availability
  metadata is returned to the model. Wired into production composition when AI
  enabled, NOT deployed. Other agents still use structured extraction/fixed handlers.
- Human-confirmed /orders/{oid}/link-conversation now links genuine same-customer/
  same-tenant chats for manual orders; stale/version/tenant checks and idempotency.
  Both clients wired. Graph provenance is human; order, stock, money, approval and
  order version unchanged. No fake conversation created. List bounded to50.
- Scoped optional audit input_hash added, codec/legacy defaults tested; no raw PII.
  Both clients render input/output fingerprints, recorded action and privacy notices,
  and expose server-wide actor/target/action filters. Richer structured input/output
  inspection remains partial. Firestore index definitions from prior batch not deployed.
- Expanded Urdu owner/settings/audit labels and native accessible numeric-field names.
  Added bilingual settings and conversation-confirmation tests. Fixed reservation
  preview production render loop by stabilizing the useResource fixture.
- Contracts regenerated:69 routes,79 schema types. Exact-money/human-dispatch guards
  preserved. No actual provider integration/model call or stored-data migration.

## Latest observed checks

- Named broad backend PASS385,1 Starlette deprecation warning. This predates the
  final budget-denial audit regression; later focused check PASS74 after its fix.
  Final post-format runtime/transport/audit subset PASS19.
- Final backend lint/types PASS208 source files/226 formatted files. No full baseline pass implied.
- Web full verify PASS81 UI tests/19 files plus9core, schema equality, tsc,ESLint,
  Vite build. Bundle warning ~590KB. .local/remaining-web-verify.log.
- Native verify PASS47 tests/13 suites, TypeScript,ESLint. remaining-native-verify.log.
- Memory integration PASS5,5 deselected; golden synthetic backend driver twicePASS.
- Synthetic rules/ledger eval60/60,incorrect0,duplicate precision/recall1.0. Does not
  measure AI; AI_EXTRACTION_RESULTS remains0/32 and unmeasured.
- Final security after runtime changes PASS offline0findings plus directory/history
  gitleaks no leaks,EXIT0; .local/remaining-security-final.log.
- Fresh canonical verify passed lint/types then stalled without a completed unit
  result; interrupted exit1. Prior Windows socketpair/emulator diagnostic remains
  background, not a new measured diagnosis. HTTP/Firestore gate NOT passed.
- Browser gate remains unpassed; no repeat port experiments or existing-server
  restarts. Axe package metadata lookup failed registry.npmjs.org ENOTFOUND; no
  package/dependency lock changed. No full AA acceptance.

## Remaining PRD source and acceptance gaps

Strict matrix all50 unique IDs:44 source-present,5 partial,1 optional absent.
Source-present is NOT release certification. Partial: FR-7.2 broader runtime beyond
Copilot; FR-7.3 richer safe audit I/O; FR-9.3 amount tolerance conservative exception;
FR-10.1 complete Urdu; FR-10.3 full accessibility. Optional real WhatsApp absent.
Manual graph linkage capability is now source-present; actual nonexistent chat
history must never be fabricated to fill a graph requirement.

Current lint/security results are collected and task evidence is finalized. Next
continue bounded remaining source work after actual status/source inspection. Full
HTTP/Firestore/browser/load, synthetic real-model/voice/device acceptance, current
APK, complete connected V1-V5/reset/recording kit and independent review remain.
Do not rerun blocked environment gates repeatedly or weaken them. No signing or
production credential access. Existing deployed/installed builds predate changes.

Legacy reply migration remains a pure read-only planner, no records changed.
Inactive reply/replay retention does not settle active/overflow/derived/backup
policy. Privacy/restore/migration/security review and human pilot/submission gates
remain outstanding. No production WhatsApp/Instagram/bank/courier accounts connected.
Before ending any next batch update this file and normal evidence/PROGRESS, then
run .venv\Scripts\python.exe scripts/account_handoff.py. The metadata checkpoint is
not a source backup and runs no tests. Never infer missing output is a pass.

SPEC-QUESTION remains: amount-tolerance wording versus exact payment/allocation
safety needs reviewed clarification; no bypass implemented. All current test
outputs collected; no background test command remains. Evidence/PROGRESS/current
matrix saved and checkpoint refreshed after final notes. Missing results are not
passes; source presence is not release approval.

## User-requested web startup attempt

npm.cmd run dev in web failed EXIT1: Vite reports5173 already in use. A local
HTTP check failed with Windows socket access permissions. No server was restarted
or killed, no alternate-port/network-policy workaround attempted. Attempted opening localhost5173 in the app preview panel; the app tool also
failed. No successful page load or current source serving is established. User may need to run the dev command from their
normal local terminal. No running command session was left by the failed launch.
