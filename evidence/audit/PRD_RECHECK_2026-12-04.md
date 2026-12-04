# Full PRD recheck - 4 December 2026

Latest implementation update: see evidence/tasks/deadline-implementation.md.
Privacy/staff UI and fresh-owner membership routes, connected synthetic setup and
both workbenches, broader runner/CI and operator benchmark/load entry points now
exist. Earlier source-gap descriptions are the audit baseline, not current absence.
Connected/live/AA/independent/release acceptance is still pending. Strict FR counts
remain46S/4P/0O; source is not release approval. Latest contracts72routes/84schemas.


## Verdict and method

**The full PRD is not complete. Do not say every feature is finished.**
Read the current PRD, required project/handoff files, release/MVP/runtime contracts,
backend implementations, generated API schema, web/native callers, tests and current
evaluation artifacts. Checked all **50 unique FR IDs**, plus goals, core flows,
acceptance scenarios, evaluation and submission obligations outside the FR list.
Preserved the same worktree. User subsequently reassigned Antigravity client work to Codex. No credential access,
cloud action, deployment, commit, push or task-status change.

Status meanings:

- **S**: implementation found in source, with tests/components identified. This
  does **not** mean release-verified, deployed, device-tested or accurate with Gemini.
- **P**: only part of the requirement is present, including missing client wiring,
  narrower behavior or incomplete required experience.
- **O**: optional implementation absent.

Initial audit: **37 S, 12 P, 1 O**. After the latest submission continuation: **46 S, 4 P, 0 O**. None is certified release-ready by this audit. Source
presence, execution evidence and release acceptance are separate. Existing shared
blockers apply to every row: full backend/HTTP/Firestore gate unavailable; current device/model acceptance remains outstanding. The latest client checks and ownership supersede the initial failures below.

All paths below are relative to D:\SellerOS. Tests listed are evidence locations,
not a claim that every test named was rerun during this audit.

## Every functional requirement

| ID | Status | Actual source / tests / clients | Remaining boundary or finding |
|---|---|---|---|
| FR-1.1 | S | `api/llm/sales.py`, `services/sales_copy.py`, `tests/test_sales.py` | EN/Urdu/Roman Urdu extraction and deterministic replies exist; actual language-model quality unmeasured. |
| FR-1.2 | S | `api/llm/sales.py`, `voice_contracts.py`, `services/messages.py`; web/native ProductPhotoIntake and VoiceIntake | Product-photo matching and WAV voice intake exist; other audio formats are not accepted directly; recording/model/device acceptance outstanding. |
| FR-1.3 | S | `api/services/sales.py`, `tests/test_sales_questions.py` | Prices/available units come from catalog; unknown product/delivery facts require seller confirmation. |
| FR-1.4 | S | `api/services/sales_pricing.py`, `sales.py`, `tests/test_sales_negotiation.py` | Floors/discount caps enforced in code; live negotiation quality unmeasured. |
| FR-1.5 | S | `api/services/sales_contacts.py`, `sales.py`, `tests/test_sales_contacts.py`; ConversationCheckout | Structured contact collection, encrypted storage, fresh quote and explicit confirmation exist. Natural address extraction accuracy is not measured. |
| FR-1.6 | S | `api/services/customers.py`, `sales.py`, `tests/test_sales_context.py`, `test_private_replies.py` | Bounded same-customer history/preferences/risk codes exist; legacy plaintext migration and full retention remain unresolved. |
| FR-1.7 | S | `api/services/messages.py`, `sales.py`, `tests/test_conversation_takeover.py`; ConversationControl | Requested/policy/abuse/uncertain handoff and takeover/resume exist; client lifecycle/interaction acceptance incomplete. |
| FR-2.1 | S | `api/ai_contracts.py`, `receipt_observations.py`, `llm/gateway.py`, `tests/test_receipt_observations.py` | Queued customer receipt-text extraction now exists alongside images, with schema validation, grounded fields, encrypted private previews and explicit human review. Both clients call it. Actual model accuracy unmeasured. |
| FR-2.2 | S | `api/services/merchant_text.py`, `advisory.py`, `operations.py`; web MerchantMessage; native records/client | Both clients now call queued AI text extraction, load private advisory results and populate editable review forms. Seller confirmation/import remains a separate action. Actual model quality unmeasured. |
| FR-2.3 | S | `api/services/reconciliation.py`, `payments.py`, `tests/test_payments.py`, `api/evaluation.py` | Deterministic R1-R9 and merchant matching exist; synthetic rules/ledger evaluation is separate from AI accuracy. |
| FR-2.4 | S | `api/services/payments.py`, `image_validation.py`, reconciliation tests | Reference, exact-image and perceptual-image comparisons exist; no general forgery guarantee. |
| FR-2.5 | S | `api/llm/gateway.py`, `ai_contracts.py`, `services/image_validation.py` | Upload metadata now records declared editing-software hints before EXIF stripping. These and visual advisory flags can only hold payment, including manual stored-evidence claims. New uploads only; heuristic coverage and tamper accuracy unmeasured. |
| FR-2.6 | S | `api/services/payments.py`, `findings.py`; order/payment-review clients | Holds and rule-based reasons exist. Explanations use a transaction fingerprint, not the raw shared transaction ID requested by the golden scenario; exact wording acceptance needs review. |
| FR-2.7 | S | `api/services/findings.py`, `operations.py`, ClarificationDraft; web/native drafts | Drafts now select the bound customer language and request evidence for the actual rule failure: duplicate, amount, sender, unreadable receipt or missing merchant record. Human approval and simulated send remain mandatory. |
| FR-2.8 | S | `api/services/jobs.py`, `job_handlers.py`, `payments.py`, `intake.py`, worker integration tests | Durable triggers/reinvestigation/idempotency exist; current deployed worker behavior not validated here. |
| FR-2.9 | S | `api/domain/state.py`, `services/payments.py`, payment ledger integration/property tests | Allocation and verification commit atomically with conservation checks; full current Firestore run blocked. |
| FR-2.10 | S | `api/services/payments.py`, `tests/test_payment_override.py`, `api/PAYMENT_OVERRIDE.md` | Owner reason/reconsideration cannot directly mark paid or bypass allocation. |
| FR-3.1 | S | `api/services/graph_events.py`, `graph.py`, `commerce.py`, graph tests | Manual orders can now be linked by a human to a genuine same-tenant/same-customer conversation through a strict, version-checked, idempotent route and both clients. The graph records human provenance; no chat, money, stock or approval state is invented/changed. Orders without actual conversations remain honestly unlinked. |
| FR-3.2 | S | `api/services/graph.py`, graph HTTP/integration tests; web/native evidence explorer | Tenant-scoped order/reference queries exist; runtime graph-query acceptance remains pending. |
| FR-3.3 | S | web `components/evidence-map.tsx`, native `components/EvidenceMap.tsx`, backend findings | Node-link/why panel source exists; browser accessibility/bilingual acceptance incomplete. |
| FR-3.4 | S | `api/domain/graph.py`, `services/graph_events.py` | Provenance and timestamps stored on graph records. |
| FR-4.1 | S | `api/services/commerce.py`, Product domain, `test_backend_owned_features.py`, catalog integration tests | Products/variants have independent transactional stock. |
| FR-4.2 | S | `api/services/commerce.py`, `reservation_worker.py`, `test_reservation_expiry.py` | Reserve/cancel/TTL expiry implemented; deployment scheduling remains an execution gate. |
| FR-4.3 | S | domain/property tests, `test_payments.py`, catalog/sales integration tests | Concurrency/oversell protection exists; service reliability repetition is not cross-replica Firestore/load acceptance. |
| FR-4.4 | S | `api/services/insights.py`; web/native inventory and charts | Threshold/available-stock indicators exist. |
| FR-4.5 | S | `api/services/insights.py`, `advisory.py`, `llm/advisory.py`; inventory clients | Both clients now request queued AI restock explanations and show code-computed quantities with product names. Model text is qualitative and guarded; actual explanation quality unmeasured. |
| FR-5.1 | S | packing endpoint/read model, web/native PackingSlip, order detail | Packing/contact review/records exist; no claim of real carrier labels. |
| FR-5.2 | S | `api/adapters/courier.py`, `services/commerce.py`, `test_workflow_adapters.py` | Clearly simulated courier booking, as permitted by PRD; live couriers absent. |
| FR-5.3 | S | `api/services/operations.py`, commerce shipment writes; both order-detail clients | Approval/dispatch/delivery timestamps displayed; progress is simulated and human-triggered. |
| FR-5.4 | S | `api/domain/state.py`, `services/commerce.py`, `tests/test_approval_policy.py` | Merchant allocation and separate human approval enforced server-side. Audit found/fixed omission resetting approval roles; see fix section. |
| FR-6.1 | S | `api/services/copilot.py`, `advisory.py`, `voice_contracts.py`; web workspace/native copilot | Both clients now wire queued AI copilot answers alongside deterministic fallback and voice-question review, with English/Urdu/Roman Urdu reply selectors. Actual device/model language quality pending. |
| FR-6.2 | S | `api/services/copilot.py`, `insights.py`, `test_copilot_ranges.py` | Fixed tenant-bound read-only reports for required topics, PKT date scopes and record citations. |
| FR-6.3 | S | `api/services/insights.py`, `copilot.py`, `advisory.py` | Numeric facts calculated in code; model classifies/questions or adds advisory text only. |
| FR-6.4 | S | `/summary/daily`, web/native DailyBrief, Speak/SpeakButton | Text summary and client TTS exist. Installed Urdu voices and real-device output unverified. |
| FR-6.5 | S | web DashboardCharts, native OverviewCharts, metrics endpoints | Charts consume deterministic metrics; preview charts are labeled synthetic. |
| FR-7.1 | S | web pages; native tabs/more/order screens; backend read/approval/import routes | Required workspace pages exist. Latest web verification is green; native verification is green; exact latest results are in fast-feature task evidence. Real-device usability remains unverified. |
| FR-7.2 | S | `api/activity_http.py`, `llm/gateway.py`, `llm/copilot_tools.py`, jobs audit; shared activityLabels and both LiveActivity clients | Real allowlisted Sales/receipt/Copilot function request/return/denial events and deterministic workflow events stream with bilingual fixed explanations. No fabricated reasoning; model and complete connected SSE acceptance remain unverified. |
| FR-7.3 | S | AuditInput/AuditOutput/AuditEvent/AuditView, commerce projection/codec, both audit viewers; `test_audit_projections.py` | Filterable append-only actor/time/actions with structured redacted input role/execution/fingerprint and committed record kind/version/status outputs. Legacy events may lack summaries. Raw customer/model content is deliberately excluded; source-present does not certify all historical data. |
| FR-7.4 | S | responsive web styles/layout, native screens, `web/e2e/workspace.spec.ts` | Phone source and narrow preview checks exist; client lifecycle regressions repaired. Device/browser acceptance and fresh APK remain outstanding. |
| FR-8.1 | S | `api/adapters/channel.py`, `services/messages.py`, `test_workflow_adapters.py` | Inbound/outbound contracts and pure simulated delivery exist. Network adapters require reviewed outbox wiring. |
| FR-8.2 | S | `api/services/simulator.py`, message/photo/voice intake; conversation launchers | Multi-customer simulated modalities exist; full simultaneous browser/device scenario not newly validated. |
| FR-8.3 | P | `api/adapters/whatsapp.py`, `api/tests/channels/test_whatsapp_contract.py` | Default-off sandbox adapter now exists: fixed provider destination, signed scoped intake, allowlisted recipients and human-approved payload resolver. Public webhook and durable production outbox integration are NOT wired; no account/number configured or real message sent. Security contract clarification required before activation. |
| FR-8.4 | S | `docs/SIMULATIONS.md`, simulator/courier payloads and client banners | Simulation labels exist in clients/payloads/docs; root README now explains product setup, architecture and real-versus-simulated boundaries. |
| FR-9.1 | S | Firebase auth/verifier/bootstrap, web/native sign-in and role checks | Seller-owner/staff implementation exists; current auth emulator/live session acceptance not rerun. |
| FR-9.2 | S | tenant-scoped repositories/services/storage, auth/negative integration cases | Isolation implementation and tests exist; current full emulator revalidation blocked. |
| FR-9.3 | P | BusinessSettings, reservation settings, product floors/thresholds, web/native settings | Approval-role controls now exist in both clients; web reservation TTL control added. Omitted fields preserve server policy. Amount tolerance remains deliberately absent because exact coverage cannot be bypassed; full language/setting interaction acceptance pending. |
| FR-9.4 | S | product CRUD/variants/photos; web ProductEditor/PhotoUpload; native inventory | Catalog feature source exists; complete interaction/error/device acceptance pending. |
| FR-10.1 | P | Shared Urdu dictionary; web/native translation contexts, TranslatedText and activity labels | Added 391 translations, translated 412 static nodes across 63 files plus 123 attribute/hook edits. Both client verification suites pass. Remaining dynamic help/error copy and real-user Urdu/RTL/device acceptance prevent claiming complete localization. |
| FR-10.2 | S | voice-question review, DailyBrief, VoiceIntake/Speak on both clients | Voice review/TTS source exists. WAV FileReader fallback and native lifecycle test mocks repaired; real-device permission/audio/TTS acceptance remains outstanding. |
| FR-10.3 | P | Bilingual labels/focus/dialog/touch/reduced-motion source; `web/e2e/a11y.spec.ts` | Added explicit axe WCAG 2.1 A/AA gate for seven preview pages, EN/Urdu and desktop/mobile (four collected tests). axe-core unavailable: registry unreachable and cache empty. User asked to install in normal terminal; no installation observed. Collection is NOT an executed accessibility pass. |

## Cross-cutting PRD obligations that FR counting misses

| PRD area | Current evidence | Outstanding requirement |
|---|---|---|
| G1/G3/G4, lifecycle and COD/prepaid safety | Source/services/unit coverage and guarded simulator | Current complete API/Firestore/client execution still required. |
| G2 prevention/forgery language | Deterministic matching, duplicate detection and safe holds | No measured real-world forgery prevention or zero-fraud guarantee. |
| G5 voice-first Urdu assistant | Voice review/TTS/basic copilot source | Broad AI client path is now wired; full localization and device/model acceptance remain missing. |
| G6 real-seller secure deployment/pilot | Local implementations and historical deployment notes | Current reviewed release, live staging smoke, consent, policy, restore/incident drills and pilot absent/unproven. |
| Agentic runtime/stack | Structured Gemini extraction/classification plus deterministic handlers | Copilot has a bounded read-only Vertex function-call loop. Sales/receipt observations also use fixed allowlisted Gemini function calls; Ops executes deterministic guarded handlers. Bilingual activity narration uses recorded events, not hidden reasoning. No unbounded general-agent/ADK claim. |
| F1 acceptance | Service tests exercise multilingual quote/confirmation/floors | Full real-model/client conversation acceptance unmeasured. |
| Trust/golden acceptance | `api/demo.py` backend fixture driver exercises duplicate/curveball/allocation/dispatch | Driver manually calls order/claim services with supplied fields; it does not run sales/vision extraction. It is not deployed/UI/full MVP golden acceptance. |
| V1-V5 and demo kit | Related negative/service tests exist | `scripts/seed_demo.py --scenario all` now runs golden plus V1-V5 isolated memory fixtures with recorded receipt observations and actual worker/reconciliation. All six passed; no live model/UI/Firestore seeding. reset_demo.py exists but was NOT executed. Recording and connected browser scenario kit remain unverified. |
| PRD section 9 deterministic metrics | `BACKEND_EVAL_RESULTS.json`: synthetic 60/60, incorrect verifications 0, mean duration | Runner now writes duplicate confusion counts/precision/recall, reconciliation accuracy/timing and `evidence/EVAL_RESULTS.md` on the synthetic corpus. Incorrect verification count is not a measured end-to-end incorrect dispatch/approval rate. |
| PRD section 9 AI metrics | `AI_EXTRACTION_RESULTS.json`: explicitly incomplete, 0/32 evaluated, no measured model accuracy | No actual receipt/chat/voice/tamper run. Current chat corpus omits price/address scoring; voice corpus/recordings absent. |
| Privacy/security release | Encryption, bounded retention candidate, pure migration planner, secret scans | Legacy data unchanged; retention/migration/backup/restore policy and independent security review still needed. `docs/SECURITY_REVIEW.md` absent. |
| Pilot | No `docs/PILOT.md` | 2-3 sellers/consent/time-saved evidence not established. |
| Public docs | Root README now documents the actual prototype; original preserved at docs/SPEC_PACK_README.md | Current instructions now exist; fresh-clone setup and complete connected demo acceptance still require verification. |
| PRD section 10 compliance | Earlier notes say credits unresolved | Registration, credits proof or approved alternative, public repository readiness, deployed current build, video, submission confirmation and rehearsal need human evidence; no success inferred. |

## Safety defect fixed during this recheck

Confirmed a real FR-9.3/5.4 regression: web/native saves omit approval-role fields;
SettingsRequest supplied `owner_or_staff` defaults, and the route replaced the
whole BusinessSettings. Saving unrelated settings reset existing `owner_only`
dispatch/outbound policy. Explicitly changing a role versus omitting it could also
reuse the same idempotency payload unnoticed.

Tests were observed failing before repair. `api/backend_http.py` now passes the
explicit field set to `OperationsService.update_settings`; the transaction merges
only supplied fields into the current policy and includes field presence in the
idempotency fingerprint. Direct full-record service callers keep their existing
replacement behavior. Owner membership/version checks remain mandatory; an owner
can explicitly change a role with a fresh request. Public schemas unchanged.

Focused route-function/service/contract checks: **33 passed**. Backend lint/types
passed (198 source files). Broader regression/security outcomes are recorded in
`evidence/tasks/prd-recheck.md` after collection. Full HTTP transport validation is
still blocked; direct route-function tests are not a TestClient/emulator pass.

## Implementation follow-up and next work

User explicitly approved client takeover. Codex implemented receipt text, metadata
holds, specific customer-language drafts, all four advisory client paths,
approval/TTL controls, server audit filtering, evaluation outputs and product/demo
documentation. See `evidence/tasks/remaining-features-implementation.md` for the latest continuation and exact results.
A bounded Copilot function-call flow was subsequently added. No fake graph/tool events were added.

Latest source boundaries: FR-9.3 amount tolerance conservative exception;
FR-10.1 complete localization; FR-10.3 accessibility acceptance; optional FR-8.3
public webhook/durable outbox integration and activation. FR-7.2/7.3 source gaps
were narrowed with real audited function steps and structured privacy projections.
Do not equate 46 source-present rows with release completion. Exact evidence:
`evidence/tasks/submission-feature-completion.md`.

Shared/human gates remain: complete HTTP/Firestore and browser/device acceptance,
real synthetic model evaluation, current APK, reviewed migrations/privacy, sustained
API load and independent release/submission evidence. No deployment/commit/push.

DECISION: retain exact allocation and independent human approval. A complete graph
or audit experience must not fabricate conversations, expose raw PII or invent tool
steps. No amount tolerance may bypass merchant matching/allocation.

## Submission continuation safety findings

Recorded V1 exposed a real R9 winner stability bug: reinvestigating a losing
R5/R7 duplicate re-held an already verified sender-backed winner. New regression
failed first. The fix preserves only an already verified winner with a confirmed
merchant record, unique eligible sender and exact committed allocation; it never
verifies a new claim. New ambiguous evidence still invalidates the winner.

SPEC-QUESTION: FR-9.3 configurable amount tolerance conflicts with strict exact
coverage/merchant allocation. Keep exact amounts until reviewed specification
clarifies a safe interpretation; no cosmetic ineffective setting was added.

SPEC-QUESTION: public WhatsApp provider callbacks need an auth exception to the
SECURITY rule requiring Firebase on every non-health route. No anonymous route
was created. Reviewed durable human-approved outbox/network wiring is also needed;
the adapter remains off and unwired, with no real credentials or sends.

Latest FR10.3 acceptance update: user normal-terminal axe run now4/4PASS in18.4s,
covering seven preview pages each in EN/Urdu desktop/mobile. Evidence:
ACCESSIBILITY_PREVIEW_PASS_2026-12-04.md. The dependency/browser preview blocker is
resolved; full connected/manual/real-device/dark-theme and release acceptance is
still not established. No broad requirement count promotion from one scoped gate.
