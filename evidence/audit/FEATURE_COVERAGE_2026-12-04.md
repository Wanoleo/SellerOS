# SellerOS feature coverage — 4 December 2026

## Scope and conclusion

The implemented system does **not** contain every full-product PRD feature.
Its payment integrity, catalog/order/reservation, human approval and synthetic
text-sales flows are substantially implemented. The full agentic, multilingual,
voice-first product remains incomplete.

This is a source inspection against the repository's `docs/PRD.md`,
`docs/MVP.md`, `docs/RELEASE.md` and API/UI code. The supplied
`SellerOS-spec-pack-v2.1.zip` could not be materialized in this session; therefore
this report does not establish byte-for-byte equivalence to that archive or
cover requirements that exist only inside it. No runtime tests were rerun for
this read-only comparison. Existing tests and user reports are supporting
evidence, not proof of every feature.

Statuses: **Implemented** means a concrete code path exists; **Partial** means
some specified behavior or client wiring is absent; **Simulated/gated** means
the implementation is deliberately non-live or disabled; **Absent** means no
implementation was found for the stated part. None is a production certification.

## Requirement matrix

This matrix records the pre-implementation baseline. Current implementation
progress and outstanding validation are tracked in
`evidence/tasks/full-feature-implementation.md`; do not treat the baseline gaps
below as a fresh review of the subsequent changes.

| Requirement | Status | Concrete coverage or gap | Evidence |
|---|---|---|---|
| FR-1.1 Customer-language conversation | Partial | Extractor understands English/Urdu/Roman Urdu; sales replies are code-authored English rather than consistently matching the customer language. | `api/llm/sales.py`, `api/services/sales.py` |
| FR-1.2 Text, product images and voice | Partial | Text ordering and receipt extraction exist; product-photo shopping recognition and client voice recording/intake are missing. Voice upload/transcription exists at backend level. | `api/llm/gateway.py`, `api/voice_http.py`, `mobile/README.md` |
| FR-1.3 Product questions and availability | Partial | Catalog selection, deterministic prices and stock checks exist; a general product-information/delivery FAQ conversation is not implemented. | `api/services/sales.py`, `api/domain/sales.py` |
| FR-1.4 Bounded negotiation | Partial | Backend enforces price floors/discount bounds; the sales model cannot propose discounts and no negotiation dialogue exists. | `api/services/commerce.py`, `api/llm/sales.py` |
| FR-1.5 Collect details and confirm order | Partial | Explicit expiring quote-code confirmation creates one stock-reserved order. Chat does not collect name, phone and delivery address; conversations require an existing customer. | `api/services/sales.py`, `api/SALES_AGENT.md` |
| FR-1.6 Customer history and conversation memory | Partial | Customer records/history and typed product/quantity/payment slots exist. No rich agent use of preferences, prior purchases and complete assistant transcript; one order per conversation. | `api/services/customers.py`, `api/services/sales.py`, `api/SALES_AGENT.md` |
| FR-1.7 Handoff to seller | Partial | Clarifications and needs-human jobs fail safely. Dedicated human takeover/resume and abuse/policy-routing workflow is not implemented. | `api/services/sales.py`, `api/services/jobs.py` |
| FR-2.1 Receipt fields with confidence | Partial | Reference, amount, timestamp, sender last-four, confidence and advisory signals exist. Full channel, sender-name/phone and receiver extraction are absent. | `api/ai_contracts.py`, `api/llm/gateway.py` |
| FR-2.2 Merchant CSV and SMS/wallet import | Partial | CSV import and seller-confirmed typed SMS proposals exist. Mobile manually enters SMS fields and uses current time; no raw-SMS/wallet-text AI parser. Web has no SMS-proposal review flow. | `api/services/operations.py`, `mobile/app/more/records.tsx`, `web/src/pages/statements.tsx` |
| FR-2.3 Deterministic reconciliation | Implemented | R1–R9 evaluate merchant evidence; independent guards control allocation. | `api/services/reconciliation.py`, `api/services/payments.py` |
| FR-2.4 Duplicate claims/images | Implemented | Transaction-reference and exact image fingerprints plus advisory perceptual similarity; not general forgery detection. | `api/services/payments.py`, `api/services/image_validation.py` |
| FR-2.5 Advisory tamper signals | Partial | Typed low-confidence/visual/metadata/instruction flags lower trust. Their existence does not establish robust tamper detection or measured live accuracy. | `api/llm/gateway.py`, `api/ai_contracts.py` |
| FR-2.6 Automatic holds and explanations | Implemented | Unmatched/conflicting claims hold orders with rule explanations. | `api/services/payments.py`, `api/services/findings.py` |
| FR-2.7 Request evidence and approve drafts | Partial / gated | Localized neutral drafts, backend approval and mobile draft screen exist. No web draft-review route; simulated sending requires DEMO_ENABLED, which deployment sets false. | `api/services/operations.py`, `mobile/app/more/drafts.tsx`, `web/src/App.tsx`, `scripts/deploy-live-worker.ps1` |
| FR-2.8 Reinvestigate on new evidence | Implemented | Durable scheduling on new merchant rows/claims and explicit recheck endpoints; worker must run. | `api/services/operations.py`, `api/services/payments.py`, `api/services/job_handlers.py` |
| FR-2.9 Allocation conservation | Implemented | Ledger and independent guards prevent over-allocation. | `api/services/payments.py`, `api/domain/payments.py` |
| FR-2.10 Owner reconsideration | Implemented | Reasoned owner request/review creates audited evidence changes; never a mark-paid bypass. | `api/PAYMENT_OVERRIDE.md`, `api/CLAIM_REVIEW.md` |
| FR-3.1 Linked transaction evidence | Implemented | Factual graph links business entities and recorded decisions with canonical backfill support. | `api/services/graph.py`, `api/services/graph_events.py` |
| FR-3.2 Cross-business graph query | Implemented backend / partial UI | Backend accepts order_id or txn_id. Clients largely expose order-scoped graph reads, not transaction-search exploration. | `api/http.py`, `api/services/graph.py`, `web/src/pages/order-detail.tsx` |
| FR-3.3 Readable node-link visualization | Partial | Explanations and node/edge lists exist; no visual interactive node-link graph. Mobile presentation is more limited. | `web/src/pages/order-detail.tsx`, `mobile/app/order/[id].tsx` |
| FR-3.4 Source/time provenance | Implemented | Nodes/edges record factual source and time. | `api/domain/graph.py`, `api/services/graph_events.py` |
| FR-4.1 Transactional product/variant stock | Implemented backend | Product/variant data and stock transactions exist; variant editor UI remains limited. | `api/domain/models.py`, `api/services/commerce.py` |
| FR-4.2 Reserve, cancel and expiry release | Implemented | Reservation/expiry services and TTL settings exist. Deployed expiry execution is separate from source existence and was not checked here. | `api/services/commerce.py`, `api/reservation_worker.py`, `api/RESERVATION_EXPIRY.md` |
| FR-4.3 Concurrency/overselling prevention | Implemented | Transactions and reservation guards; previously tested concurrent behavior. | `api/services/commerce.py`, `api/integration/` |
| FR-4.4 Low-stock thresholds | Implemented | Deterministic available-stock thresholds and UI indicators. | `api/services/insights.py`, `web/src/pages/inventory.tsx` |
| FR-4.5 Restock intelligence | Partial | Deterministic seven-day velocity and quantity recommendation endpoint exist; no LLM explanation layer and limited client exposure. | `api/services/insights.py` |
| FR-5.1 Shipping and packing preparation | Partial | Shipment/order records exist; no complete packing-slip/label and address-preparation workflow. | `api/services/commerce.py`, `api/services/operations.py` |
| FR-5.2 Courier booking | Simulated / gated | Synthetic booking exists, acceptable as the documented demo adapter; no real courier booking. Production DEMO_ENABLED=false disables simulated fulfillment too. | `api/services/commerce.py`, `scripts/deploy-live-worker.ps1` |
| FR-5.3 Dispatch/delivery progress | Simulated / gated | Guarded transitions and timestamped synthetic shipment records exist; no real courier webhook/tracking service. | `api/services/commerce.py`, `api/services/operations.py` |
| FR-5.4 Human approval guard | Implemented | Payment verification, current human approval and dispatch are separate server-enforced steps. | `api/services/commerce.py`, `api/domain/state.py` |
| FR-6.1 Voice/text multilingual copilot | Partial | Text keyword-routed read-only assistant exists; no voice input/output or general multilingual conversational copilot. | `api/services/copilot.py`, `mobile/app/more/copilot.tsx`, `web/src/pages/workspace.tsx` |
| FR-6.2 Business questions from records | Partial | Deterministic metrics/tools exist, but general date-aware questions and richer best-seller/restock answers are limited. Reports are bounded to 100 orders/products. | `api/services/copilot.py`, `api/services/insights.py` |
| FR-6.3 Code-owned numbers and citations | Implemented | Financial values are computed by code; answers carry record citations. | `api/services/copilot.py`, `api/services/insights.py` |
| FR-6.4 Daily text/voice summary | Partial | Daily summary data exists; spoken summaries/TTS and voice delivery do not. | `api/services/insights.py`, `api/backend_http.py` |
| FR-6.5 Dashboard metrics | Implemented | Actual order/payment/revenue metrics and charts, with bounded scope. | `web/src/pages/today.tsx`, `mobile/app/(tabs)/index.tsx` |
| FR-7.1 Seller workspace | Implemented | Orders, reviews, approvals, inventory and merchant records are present; individual gaps are listed separately. | `web/src/App.tsx`, `mobile/app/` |
| FR-7.2 Live activity feed | Partial | Authenticated SSE exists at backend. Web uses manual audit refresh; no complete connected live step/tool stream in either client. | `api/activity_http.py`, `web/src/pages/workspace.tsx`, `mobile/app/more/activity.tsx` |
| FR-7.3 Filterable audit viewer | Partial | Append-only audit with actor/time/correlation and state hashes exists. UI lacks full action/actor/date filters and detailed safe input/output drill-down. | `api/domain/models.py`, `web/src/pages/workspace.tsx`, `mobile/app/more/activity.tsx` |
| FR-7.4 Phone usability | Implemented, bounded acceptance | Responsive web and native Android app exist. User reports APK installed and working; independent broad device/accessibility acceptance is not claimed. | `mobile/`, `web/src/`, user report |
| FR-8.1 Channel adapters | Partial | Synthetic ingestion/outgoing boundaries exist; no production channel adapter integration found. | `api/services/messages.py`, `api/services/operations.py` |
| FR-8.2 Multi-customer text/image/voice simulator | Partial | Text conversations and receipt-image processing exist. Client voice flow is unavailable. | `api/services/messages.py`, `mobile/app/chat/[id].tsx`, `web/src/pages/conversations.tsx` |
| FR-8.3 Optional WhatsApp Cloud API | Absent, optional | No real WhatsApp adapter found. Instagram integration is also absent; neither should be implied by synthetic chat. | `api/services/messages.py`, `api/SALES_AGENT.md` |
| FR-8.4 Honest simulation labels/docs | Partial | UI/docs label simulations. The PRD-referenced `docs/SIMULATIONS.md` is absent; simulation details are distributed across other files. | `docs/`, `api/SALES_AGENT.md`, `mobile/README.md` |
| FR-9.1 Seller authentication and roles | Implemented | Firebase sign-in with owner/staff membership checks. No self-service membership discovery should be inferred. | `api/security/`, `web/src/lib/session.tsx`, `mobile/src/state/sessionContext.tsx` |
| FR-9.2 Tenant isolation | Implemented | Seller-bound auth, storage/repository operations and clients; prior negative tests exist. | `api/security/`, `api/repo/`, `mobile/__tests__/tenantIsolation.test.tsx` |
| FR-9.3 Business settings | Partial | Floors, discount limits, time window, language, TTL and stock thresholds exist across services. General configurable approval policies are absent. Exact monetary matching is intentional and must not be weakened. | `api/domain/backend.py`, `web/src/pages/settings.tsx`, `mobile/app/more/settings.tsx` |
| FR-9.4 Catalog/photos/variants management | Partial | Catalog CRUD and backend photo/variant references exist. Current editors do not provide a complete photo-upload/variant-management workflow. | `api/domain/models.py`, `web/src/components/product-editor.tsx`, `mobile/app/more/inventory.tsx` |
| FR-10.1 Complete English/Urdu RTL UI | Partial | Language switching/RTL and translated navigation exist; substantial forms, error/help text and new screens remain English. | `web/src/lib/i18n.tsx`, `mobile/src/i18n/`, UI source |
| FR-10.2 Accessible voice input/spoken summaries | Absent in clients | Native recording/conversion is disabled; no seller TTS/spoken daily summary. Backend WAV transcription is only one part of this requirement. | `mobile/README.md`, `api/voice_contracts.py`, `api/llm/gateway.py` |
| FR-10.3 Accessibility basics | Partial / unverified | Labels/focus/reduced motion/touch-target work exists. Complete WCAG AA, screen-reader, large-font and keyboard review is not evidenced. | `web/src/brand.css`, `mobile/src/theme/tokens.ts`, `docs/QA.md` |

## Practical missing/incomplete work

1. Client voice recording/upload/conversion, seller spoken answers and summaries.
2. Product-photo recognition and richer customer product/delivery questions.
3. Price negotiation within deterministic seller limits.
4. Collect customer contacts and delivery details inside the sales conversation.
5. Customer-language replies, richer memory and a seller takeover/resume workflow.
6. Full receipt field coverage and measured extraction/tamper accuracy.
7. Raw merchant SMS/wallet-text extraction plus correct timestamp review; finish web SMS confirmation UI.
8. Web clarification-draft review and deliberate demo/live sending configuration.
9. Visual evidence graph and transaction-reference search UI.
10. Restock explanations, full copilot answers and usable date-scoped business questions.
11. Complete packing/shipping workflow; real courier/channel integrations only if intentionally in scope.
12. Connected live activity feed and filterable audit drill-down.
13. Complete product-photo/variant editing, Urdu copy and accessibility review.
14. A canonical simulation document and accurate current handoff notes.

## Release and claim limits

- Real courier, WhatsApp and banking integration are **not required to call the labeled demo adapter complete**. Optional WhatsApp and post-hackathon banking are not missing mandatory MVP features.
- However, MVP explicitly includes SMS confirmation and clarification drafts. Backend availability alone does not make those complete across web/mobile or usable in a deployment with sending disabled.
- The most recent attempted web UI deployment was blocked by expired Firebase CLI authentication. A later successful deployment is not evidenced in this session.
- Existing backend evaluation is explicitly synthetic and excludes AI extraction/live integrations. It does not establish measured live multilingual OCR/ASR/order-extraction accuracy, pilot effectiveness or broad fraud detection.
- Demo video, submission assets, independent release review, deployed rollback/restore drills and live capacity acceptance were not verified here. Do not label them absent solely because this source inspection did not find proof.
- No application behavior, cloud configuration or protected specification was changed by this comparison.
