# Backend contract handoff — 4 December 2026

## Latest remaining-feature contract update

Codex client takeover continues.69 routes/79 schemas now include human-confirmed
POST /orders/{oid}/link-conversation; genuine same-customer chat, version/tenant
checks, no financial/order/approval mutation. Both clients wired. AuditView adds
optional input_hash; old events are null, no raw input logged. Both audit clients
now expose actor/target/action server filters and fingerprint inspection. Bounded
Copilot function calling is wired into AI-enabled worker composition, not deployed.
Web81+9 and native47 checks passed. Exact final evidence and blockers:
`remaining-features-implementation.md`. Prior counts/failures below are historical.

## Prior client takeover follow-up

User explicitly authorized Codex client takeover. Merchant/copilot/restock/receipt
queued AI paths are now wired in web/native; policy controls and web TTL added.
Web78+9 and native43 tests, type/lint/build checks passed. Original failures below
are historical. New /claims/extract-text private receipt preview and evidence
metadata_anomaly are in regenerated68-route OpenAPI/TypeScript. Exact audit action/
actor/target filters now run server-side; client action filter is wired. Firestore
indexes are source-only. Current limitations and final check results are in
`fast-feature-implementation.md`; no Antigravity completion or deployment inferred.

## Historical backend/privacy handoff

Strict PRD audit: `evidence/audit/PRD_RECHECK_2026-12-04.md`. Confirmed missing
client wiring for `/statements/extract-text`, `/inventory/explain`, `/copilot/ask-ai`
and `/advisories/{aid}`; backend contracts below already exist. Both settings UIs
lack approval-role selectors; web lacks reservation TTL control through `/settings`.
API now preserves omitted business-setting fields transactionally, including
owner-only roles, so unrelated saves cannot reset policy defaults. Explicit role
changes still require owner authorization/version/fresh request. Contract unchanged.
Do not interpret this backend safety repair as completed policy controls or UI.

New seller takeover replies now encrypt stored text with the configured vault.
Conversation API responses still contain ordinary authorized `text` and
`sales_reply` fields; ciphertext fields are internal and absent from public
response schemas. No UI workaround is required.

The owner retention response adds optional `conversation_ids` and `chat_before`.
Generated OpenAPI/TypeScript snapshots have been refreshed. Expired inactive
histories/replay copies use `Expired conversation content` tombstones; keep these
visible as retention notices and never treat them as model replies or errors.

Latest client typecheck observed a failure at
`web/src/test/client-interactions.test.tsx:262`: a fixture casts `channel: whatsapp`
to `ConversationView`, whose established channel is `simulator`. Backend has not
enabled WhatsApp. Please correct the fixture/type boundary within client ownership;
do not widen contracts or imply a real channel connection to satisfy the test.
Mobile typecheck passed. This is a handoff note, not a client completion claim.

Fresh combined-client checks later on 4 December reproduced the same web fixture
type failure. Mobile `npm.cmd run verify` passed types/lint but failed Jest:
3 failed, 39 passed. Failures in `__tests__/clientInteractions.test.tsx` involve
VoiceIntake lifecycle/cache cleanup, where `listener.remove()` at
`mobile/src/components/VoiceIntake.tsx:140` sees an undefined listener; act warnings
also occur. Please inspect the mock/cleanup contract and return exact results.
Codex has left these exclusive client paths untouched. No client handback received.

Read-only diagnosis for the native failures: the expo-audio mock returns a fresh
stream object each render; AppState.remove is not stably mocked in most cases.
The lifecycle test calls ui.unmount() without await and restores the listener spy
immediately afterward. Installed RNTL dist/render.d.ts declares asynchronous
unmount. Check stable hook/subscription mocks, awaited act for background events,
and awaiting unmount before mockRestore; verify rather than merely adding optional
listener cleanup to silence tests. This is an inference from source, not a repair.

New API source is available locally. Do not call hosted production endpoints for
these features until the coordinated API/worker release. Existing deterministic
preview and copilot endpoints remain supported. Generated types are in
`web/src/lib/contracts.ts`; Codex owns generation and final schema checks.

## Queued AI advisories

All calls require the current Firebase bearer token, seller-bound path and an
Idempotency-Key on POST. Preserve the same POST key/body on retries. Use a fresh
key for a different question/text. Do not send raw content in query strings.

| POST path under /sellers/{sid} | Body | Purpose |
|---|---|---|
| /statements/extract-text | {text, language} | Merchant credit extraction preview |
| /copilot/ask-ai | {text, language} | Structured read-only business question |
| /inventory/explain | {language} | Computed restock quantities with AI commentary |

`language` is en, ur or roman_ur, default en. Text limit is 3000 characters.
Each returns HTTP 202 `{advisory_id, run_id}`. Track the existing job-status route;
then GET `/sellers/{sid}/advisories/{advisory_id}`. The result is requester-only,
even among members of the same seller. It expires from interactive access after
24 hours and is included in private retention/tenant erasure.

Polling envelope: `{advisory_id, task, ready, result}`. Pending result is null.

- merchant_text result: mode=ai_preview, rows=[{reference, amount_paisa, timestamp,
  sender_last4, confidence_bps}], warnings=[], requires_confirmation=true. Fields
  can be null when ambiguous/unconfirmed. All money is already integer paisa.
  Populate the existing editable SMS review form. Do not automatically propose or
  confirm/import it. Seller must correct missing fields and explicitly confirm
  merchant ownership through the existing proposal/confirmation flow.
- copilot result: existing CopilotAnswer shape: mode=deterministic, intent, answer,
  citations, numbers. Model classifies a fixed report; code computes the figures.
  Display citations. No write/action/approval capability is provided.
- restock result: mode=ai_explanation, items, explanation, advisory_only=true,
  citations. Items carry product_id, available_stock, low_stock, units_sold_7_days,
  recommended_quantity, window_days, target_days and basis. Show quantities from
  items; commentary is advisory. Never create purchase orders automatically.
  Current bounded explanation supports up to ten inventory items and a bounded
  result; report_limit means fall back to the deterministic recommendations.

Handle failed/waiting-human/expired/disabled-worker errors honestly. Preserve the
existing deterministic routes as an explicit fallback, without claiming AI ran.

## Voice, receipt and handoff candidates already present

- POST /sellers/{sid}/copilot/voice: raw WAV, same transport as VoiceIntake,
  returns {voice_id, run_id}. After job processing, GET /copilot/voice/{voice_id}
  returns text/language/confidence_bps/requires_review. User corrects the question
  and separately asks it. Never route a seller question through customer sales.
- GET /sellers/{sid}/evidence/{eid}/observations returns receipt-review entries
  {submission_id, order_id, fields, advisory_only:true}; fields include optional
  channel, sender_name/phone, receiver_name/phone/last4 and confidence_bps by field.
  Empty array is valid for earlier receipts. Display is advisory, not payment proof.
- Conversation reads include handoff_reason: uncertain, policy, abuse, requested,
  seller or null; human_takeover means automation paused. Existing takeover/resume
  routes and version checks apply. Existing encrypted checkout/contact controls
  remain in place.
- Shipment GET now includes tracking_number prefixed SIM-, approved_at,
  dispatched_at and delivered_at once simulated delivery is recorded. Preserve
  simulated labels and separate human dispatch approval.

## Business approval settings

GET/PUT /settings/business adds dispatch_approval_role and outbound_approval_role:
owner_or_staff (existing default) or owner_only. Persist the current values when
changing unrelated settings. Only owner may edit settings. Staff may pack a
shipment approved by the owner, but cannot provide owner-only approval. There is
no automatic approval mode or amount-mismatch bypass.

## Verification status

Focused advisory tests and gateway fake fixtures passed before final additions.
The combined backend/emulator/regression gates are being run by Codex; this is
an implementation contract handoff, not a deployed-release or completion claim.

## Superseding submission continuation - 4 December 2026

User explicitly transferred client ownership to Codex; preserve all prior work.
Latest contracts:69 routes/81 schemas. AuditView adds optional input_summary
(role, execution, request_hash) and output_summary (record_kind/version/statuses),
strict redacted enums only. Legacy events omit them. Both audit viewers updated.
Sales/receipt use fixed allowlisted Gemini function calls with request/return/
denial audits. Shared Urdu runtime dictionary671 keys; real activity narration
is bilingual. Connected native golden_path maps to golden; start-chat label does
not promise receipt seeding. WhatsApp adapter source is disabled and UNWIRED.
Final web81+9/build and native48/type/lint passed; no live model/device/browser/
newAPK/deployment acceptance. See submission-feature-completion.md and CURRENT_WORK.

## Latest deadline batch contract update

Codex retains user-assigned client ownership.72routes/84schemas. New fresh-owner
GET /members and PUT /members/{member_uid}: expected_version0fornew,role staff|null;
versioned revocations, owner/self protected, grants do NOT create Auth accounts or
send invitations. New POST /simulator/prepare: strict nonce32hex,scenario,as_ofUTC,
confirmed=true; HTTP key binds entire additive synthetic setup. Owner/simulator
scope/encrypted customer prerequisites mandatory; returns dataset/PNG fixtures/
chat job IDs only, no invented order/payment/approval. Both Settings workbenches
use normal sales/receipt/approval paths and show actual failures. Privacy controls
use existing fresh-owner routes and retain server erasure gate. See latest task
evidence for scopes and unpassed runtime/release checks. No deployment implied.
