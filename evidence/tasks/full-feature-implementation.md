# Full feature implementation — active work

User explicitly requested implementing every gap in the 4 December feature review.
No commits, deployment or source resets are authorized by this implementation
step. Payment verification, tenant isolation and independent human dispatch
approval remain mandatory. Do not mark this task complete based on a partial batch.

## In progress / implemented candidates

### Latest continuation - 4 December

Private seller-reply repair: new takeover replies now use scoped encryption at
rest/in replay storage, with authorized plaintext reads/exports and unchanged
public schemas. Passed 118 broader core tests, 39 conversation/contract tests,
three memory-only integration cases, lint/types and secret scans. See
`private-seller-replies.md`. The current 50-FR matrix is
`evidence/audit/FEATURE_READINESS_CURRENT.md`; real-user privacy readiness still
requires legacy migration and complete reply/replay retention cleanup.

Extraction benchmark continuation: offline scorer, 20 synthetic receipt images
and twelve multilingual chat cases now exist. See `extraction-benchmark.md` and
`eval/README.md`. Combined focused tests: 70 passed; backend lint/types passed.
Actual model outputs and voice recordings remain outstanding; the generated
empty-template report correctly shows 0/32 evaluated and no measured accuracy.

See `backend-continuation-2026-12-04.md` for the latest exact checks. Repaired
malformed customer risk-note handling with failing-then-passing regression tests;
59 focused backend tests pass. Web verify/build (67 UI + 9 core), mobile verify
(35), backend lint/types, synthetic golden/evaluation and secret scans pass.
The current full backend gate is blocked by Windows localhost socket creation;
Firebase emulator startup also timed out before tests. Do not carry forward
older full-suite passes as validation of the newest backend additions.
`ANTIGRAVITY_RESULTS.md` is still absent; client handback is unconfirmed.

### Deadline work split requested by user

Current ownership and remaining work are in `ANTIGRAVITY_HANDOFF.md` alongside
this file. Antigravity is assigned client completion/localization/accessibility;
Codex retains backend/shared/contracts/packaging/final verification. This handoff
does not establish that Antigravity has started. Earlier inventories below are
historical; do not rebuild features already implemented in the local workspace.
Latest local voice-question, receipt-observation, encrypted checkout/history and
handoff candidates passed 24 focused unit tests and mypy before further adapter
changes. Adapter timestamp tests then passed; private-review HTTP fixture was
corrected to follow immutable submission transitions and awaits a confirmed rerun.
Workspace interruption lost later command output; full gates remain pending.

### Current verified checkpoint

| Check | Observed result |
|---|---|
| Backend lint/type/unit checks | Passed; 554 unit tests |
| Full Firebase emulator suite after quota contention fix | 84 passed |
| Web schemas/types/lint/tests/build | Passed; 67 UI tests and 9 core tests |
| Native types/lint/tests including chronological history | Passed; 35 tests |
| Native production JavaScript/Hermes bundle export | Passed; Android bundle and assets exported locally; this is not an APK |
| Desktop/mobile browser navigation, payment hold, RTL and sign-out | 2 passed |
| APK packaging | Blocked: offline cache lacks Media3 1.9.1, commons-io 2.6 and other newly required audio/document-picker dependencies |
| Production dependency audits (web/native) | 0 known vulnerabilities reported by npm audit --omit=dev |
| Backend dependency audit | No known vulnerabilities; editable local application excluded by the scanner, application source checked separately |
| Secret scan after build/emulators stopped | Completed; no leaks found in directory or git-history scan |
| Synthetic deterministic payment evaluation | 60/60 cases; zero incorrect verifications; excludes AI extraction and live integrations |
| Deployment | Not attempted for these changes |

Added saved reply history and chronological presentation, seller takeover/resume
with fenced-worker race guards, repeated-order quote confirmation, bounded
product-photo intake/identification, code-authored product/delivery answers,
catalog photos/variants, contact review in conversations, web packing-slip printing
and native user-controlled packing-detail sharing. Native evidence exploration
and authenticated live audit are wired; per-seller workflow simulation remains
explicitly disabled unless configured. See `docs/SIMULATIONS.md`.

The first security attempt encountered locked Gradle cache files and a disappearing
emulator log while those tools were running. A separate rerun after both stopped
completed successfully. Reviewed exact vendor-file false positives remain narrowly
allowlisted; application source and signing credentials are not broadly excluded.

No new APK was produced. The existing `.local/artifacts/SellerOS-internal.apk` is
older and must not be presented as this batch. Run the existing builder without
`-Offline` from a normal terminal to obtain the new dependencies, using the same
SDK and private signing directory. Do not replace or regenerate the signing key.

- Merchant text preview endpoint: deterministic explicit field extraction; ambiguous
  amounts/references and missing timezones require correction; no ledger mutation.
  Seven parser/auth/tenant tests plus existing contract tests passed (18 combined).
- Web merchant SMS preview, correction, proposal staging and explicit confirmation.
- Web clarification draft review and explicitly simulated send approval UI.
- Interactive web evidence map and transaction-reference exploration.
- Authenticated fetch/SSE activity, bounded parser, cancellation, reconnect backoff;
  page-scoped audit filter and safe audit state-fingerprint details.
- Web phase passed 60 UI + 9 core tests and build, before subsequent voice additions.
- Safe negotiated sales quotes and EN/Urdu/Roman Urdu replies. Code clamps discount
  against seller policy and every product floor; confirmation rechecks catalog,
  policy, offered price and worker fence. Negotiation/sales tests: 26 passed after
  correcting the test fixture to use TenantData.business_settings.
- Mobile merchant import repair: source values csv/sms, actual timestamp, decimal
  money parsing, removal of prefilled live SMS data, proposal confirmation state.
- Shared bounded PCM WAV encoder, web/native voice controls and read-aloud buttons.
  SDK-matching expo-audio/speech/document-picker installed; npm audit 0. Audio
  encoder tests passed. Typechecks passed before subsequent UI wiring.

## Pending validation and immediate cleanup

- Check native recording lifecycle: permission resolving after unmount/background,
  stop immediately on format/size failure, delete only app-owned picker cache copies.
- Web voice onstop currently creates AudioContext outside its try; handle unavailable
  context/device errors and media-recorder error events. Preserve exact clip on retry.
- Extend meaningful tests for SMS proposal UI and native import contracts, streaming
  boundaries/auth cancellation and audio byte uploads/idempotency.
- Format new TS/TSX, run web/mobile full verification and backend full verification.
- Regenerate OpenAPI/web contracts after any new routes. Current path count is 58;
  test_contract_static.py legitimately changed from 57 to 58.
- Re-run Expo prebuild after final native app config to enable microphone permission,
  preserve internal signing/path-limit plugin and inspect merged manifest. A new APK
  will be required; installed APK is the previous version.
- Browser inspection, native bundle checks and device acceptance remain outstanding.

## Remaining implementation scope (do not silently drop)

The numbered list below is the original gap inventory, retained for provenance;
some entries are now implemented above. Current unresolved source work is seller
voice-question intake; broader receipt observations and labeled extraction/tamper
evaluation; richer contextual agent use of customer history/preferences; real
per-account channel/courier adapters; full Urdu/accessibility acceptance. Device
voice/photo acceptance, the new APK and deployment are also outstanding. This
batch does not satisfy the entire roadmap.

1. Daily spoken summary and richer localized/date-scoped business answers/restock explanations.
2. Seller voice question intake (current added voice control is customer conversation intake).
3. Product-photo recognition and richer product/delivery FAQ support.
4. Full contact/address checkout collection with encrypted profile storage and review.
5. Full assistant history, richer customer preferences/history, multiple-order conversation memory.
6. Seller takeover/resume workflow, with safe role/tenant checks and no autonomous commitments.
7. Expanded receipt observation fields and actual labeled extraction/tamper evaluations.
8. Safe per-seller simulation capabilities; outgoing draft send/courier simulation remain gated
   by DEMO_ENABLED=false in the existing deployment. Never flip global demo mode as a shortcut.
9. Configurable per-seller WhatsApp/Instagram/courier integration adapters. User answered
   "All courier provider and whatsapp accounts for now"; no specific provider credentials or
   API contracts supplied. Do not pretend arbitrary providers are connected. Implement clear
   extensible boundaries/configuration and document activation requirements.
10. Packing/shipping details and printable records, real tracking only with configured adapters.
11. Native evidence graph/explorer and connected live activity/audit enhancements.
12. Product photo/variant editor flows across web/native.
13. Complete Urdu translation and accessibility review, including new features.
14. docs/SIMULATIONS.md and current handoff documentation; do not edit protected normative specs.
15. Final regression/security/dependency/emulator/contract gates; honest feature matrix refresh.

## Constraints and provenance

### Recovery checkpoint

Local execution recovered after an invalid Windows sandbox path interrupted the
previous session. Pending process output was lost; old APK files must not be
reported as a new build. No deployment, commits or pushes were performed.

Additional candidates now implemented: append-only assistant reply history,
human takeover/resume and worker race guards, multiple orders with independent
quote confirmation, bounded product-photo identification, deterministic product
and delivery answers, catalog photo/variant editors, in-conversation encrypted
contact review, packing preparation, native evidence explorer and live audit.

Last completed checks: web 66 UI + 9 core tests and build; native 35 tests;
desktop/mobile browser acceptance 2 tests. Backend baseline passed 552 tests and
secret scans before the newest quota regression test. Emulator run had 83 pass
and one concurrent quota failure; bounded shared-process admission stripes were
added without replacing durable transaction guards. Targeted quota tests passed
17 tests. Full baseline and emulator suites are being rerun after recovery.

Expo Android prebuild completed with microphone permission, no background audio,
backup disabled, HTTPS-only and persistent internal-signing/path-limit plugin.
The new offline APK build result was lost; installed/artifact APK is older.

Remaining source gaps include seller voice questions, expanded receipt observation
fields and measured vision accuracy, richer contextual memory, production channel
and courier adapters, complete Urdu/accessibility coverage and final handoffs.
Do not mark this task complete based on the implemented batches.

- Full-feature request is user authorization to edit backend/web/mobile; earlier
  leave-mobile instruction was superseded long ago.
- No subagents: current developer instructions prohibit delegation without explicit request.
- No paid model calls in tests; use recorded/fake providers and synthetic data.
- Existing repo sources mostly untracked; preserve them and all local work.
- Firebase CLI authentication was expired at the last deployment attempt.
- Tool network policy previously blocked dl.google.com. User's normal terminal
  downloaded SDK/native dependencies. Offline build is allowed, but may lack new artifacts.
- Installed Expo 58.0.12 types expose useAudioStream with PCM buffers; available
  expo-speech 58.0.4 and expo-document-picker 58.0.5. Standard native capture config
  enables RECORD_AUDIO only and keeps background recording/playback disabled.

## Reply-retention recovery and verification - 4 December 2026

Continued from the account handoff in the same worktree. Actual source contained
an unrecorded retention candidate for inactive expired reply histories and bounded
conversation replay snapshots. Preserved it; added tenant/version/batch progress
regressions and full-plan integration coverage. No Antigravity client edits.

Observed: 73 focused unit tests; 5 memory-only integration cases (5 Firestore cases
deselected); 2 existing media/chat retention regressions; backend lint/types;
synthetic golden driver twice; offline security and directory/git-history secret
scans all passed. Full verify stalled after 22 progress dots and was interrupted.
Bounded diagnostic confirmed Windows socketpair/accept hang during asyncio loop
construction. Emulator hub again failed to activate localhost port 4400 within
60000ms before pytest started. Full baseline/emulator gates are NOT passed.

See `evidence/tasks/reply-retention.md` for exact commands and privacy limits.
Legacy plaintext migration, active-history/overflow/derived-record/backup policy,
client handback, fresh APK, measured model/device acceptance and release gates
remain outstanding. No commit, push, deployment or release claim.

## Continued backend feature/security work while user away - 4 December 2026

Added read-only legacy-reply encryption planning (no writer/migration); repaired
IBAN minimization across sales/preferences/catalog/copilot text; preserved report
dates in seller voice review; expanded multilingual qualitative-restock validation.
Source changes and failing-before/passing-after evidence are recorded in
`backend-away-continuation.md` and its linked task evidence.

Passed 349 combined focused backend cases, 5 memory-only integration cases,
2 security/continuity cases, backend lint/types, 60/60 synthetic rules/ledger eval,
all twenty reliability repetitions (8 cases each), golden fixture driver twice,
offline security and directory/git-history secret scans. These are not complete
HTTP/Firestore, API load, live-model or device acceptance. Full baseline/emulators
remain blocked by documented localhost behavior.

Fresh web verify failed at the owned client fixture whatsapp/simulator mismatch.
Mobile types/lint passed, Jest had 3 failures/39 passes, involving asynchronous
VoiceIntake listener cleanup/mocks. Left client files untouched and added actionable
findings to ANTIGRAVITY_API_READY.md; no handback exists. Remaining APK, provider,
model/device/RTL/accessibility, legacy migration/retention and human release gates
remain explicit. Updated CURRENT_WORK.md and refreshed same-machine checkpoint;
no commit, push, deployment or roadmap completion claim.

## User-authorized client takeover and fast feature implementation - 4 December 2026

User explicitly reassigned Antigravity client ownership. Added customer receipt-text
preview, metadata advisory holds, targeted customer-language drafts, four queued AI
paths in both clients, reply-language selectors, approval roles, reservation expiry
controls, global audit filters and synthetic metrics/docs. Fixed WAV picker and
native settings/lifecycle regressions. Details: fast-feature-implementation.md.

Latest observed: backend named365 tests; lint/types203 source files; memory5 passed/
5 deselected; web78 UI+9core/schema/type/lint/build; native45 tests/type/lint;
synthetic eval60/60,duplicate precision/recall1.0,incorrect0; golden driver twice;
offline security and directory/history secret scans passed. Final UI/test-only
settings follow-up reran offline security, not full secret scans. Full canonical
verify/HTTP/Firestore and browser are NOT passed. Model/device/APK/full demo kit
and independent release/human gates remain. Strict50-FR matrix:43S/6P/1O, not PRD
completion or release approval. CURRENT_WORK and account-switch handoff refreshed.
No commit, push, deployment or credential action.

## Remaining-feature continuation - 4 December 2026

Added bounded real Vertex Copilot function calling, scoped audit request
fingerprints and actor/target client filters, manual-order genuine-conversation
linking in API/web/native, more Urdu owner/audit copy and accessible field labels.
Fixed a reservation preview render loop. Details: remaining-features-implementation.md.
Latest passed: named385 backend cases (before final budget-audit case),74 final
focused cases,19 post-format cases, lint/types208 files, web81+9/build, native47,
memory5/5 deselected, golden twice/eval60, final security/secret scans. Counts
are overlapping scopes and must not be added. Full verify stalled/interrupted;
HTTP/Firestore/browser/axe/model/device/newAPK and other release gates remain.
Strict matrix44S/5P/1O across50 FRs; no full roadmap or release completion claim.
Amount tolerance remains a SPEC-QUESTION; exact payment/allocation unchanged.

## Submission-focused continuation - 4 December 2026

See submission-feature-completion.md for full source, failures-before, fixes and
scope evidence. Added shared Urdu671 keys/391 entries,412 text nodes/123 attribute
edits, real fixed Sales/receipt Gemini functions, typed redacted audit I/O, bilingual
activity narration, a default-off UNWIRED WhatsApp sandbox adapter, and golden/V1-V5
isolated recorded fixtures. V1 exposed and fixed a real verified-winner R5/R7
reinvestigation regression without relaxing R9/allocation/human approval guards.
Connected native simulator controls now honestly create chats only.

Observed415 named backend,18 final channel/demo/stability cases, lint/types215
source files, web81 UI+9core/build, native48, memory5/5 deselected, eval60/60,
golden twice, seed six scenarios, final offline/secret scans all passed in their
named scopes. Four a11y tests only collected: axe-core absent, normal terminal
install requested, no answer yet. Full verify/HTTP/Firestore/browser/WCAG/model/
device/APK/release not passed. Strict50-FR source matrix46S/4P/0O, not completion.
No commit, push, deployment, reset, process restart, credentials or real sends.

## Deadline implementation follow-up - 4 December2026

See deadline-implementation.md. Added owner staff membership APIs/UI, web/native
privacy/identity/export/gated erasure, additive persisted synthetic setup and both
workbenches,74translations(745keys), expanded repository runner/CI, operator live
benchmark/read-load source and connected browser acceptance source.72routes/84schemas.
Observed119combined backend,17final relevant,5memory, web81+9/build, native48 and
clean final types/lint, synthetic eval60, seed allsix. Counts overlap. Project lint
and security passed before final fixture-only assertions/artwork; no full canonical/
HTTP/Firestore/browser/model/device/release pass. Axe registry ENOTFOUND. Source
matrix46S/4P remains; human/spec/runtime boundaries explicit. No external actions,
reset/process restart/commit/push/deploy/credentials. Worktree/handoff preserved.
