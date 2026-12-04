# Current source readiness - 4 December 2026

## Latest strict PRD recheck

The detailed audit at `PRD_RECHECK_2026-12-04.md` supersedes the status judgments
in the earlier table below. All 50 unique PRD IDs were matched exactly once:
**44 source-present, 5 partial, 1 optional implementation absent**. Source-present
does not mean finished or release-verified. The recheck also covers non-FR demo,
evaluation, runtime, documentation, pilot and submission obligations. It found
and repaired settings saves silently resetting owner-only approval roles.

The older source-readiness snapshot is retained below for provenance. Use the
strict recheck and `evidence/tasks/remaining-features-implementation.md` for current gaps and checks.

## Earlier source-readiness snapshot

This supersedes the **gap descriptions** in the historical pre-implementation
matrix `FEATURE_COVERAGE_2026-12-04.md`. It is not release approval. Source and
targeted tests are distinguished from real-device, live-model and full regression
acceptance. All 50 PRD requirement IDs are listed below; none is marked merged or
released by this document. Codex has not received `ANTIGRAVITY_RESULTS.md`.

**Candidate** means the local implementation exists and still needs the combined
gates. **Partial** identifies a remaining scope/acceptance gap. **Simulated** is the
explicitly labeled local adapter permitted by the PRD. Existing deployed/installed
versions must not be assumed to contain these changes.

| Requirement | Current status | Source/evidence and remaining boundary |
|---|---|---|
| FR-1.1 Customer-language replies | Candidate | `api/services/sales_copy.py`, `api/services/sales.py`; bounded EN/Urdu/Roman Urdu replies; measured model-language acceptance pending. |
| FR-1.2 Text/product photo/voice intake | Candidate | `api/voice_contracts.py`, `api/llm/sales.py`, client VoiceIntake/ProductPhotoIntake components; actual device/model acceptance pending. |
| FR-1.3 Product questions/stock | Candidate | `api/services/sales.py`; code-authored catalog/price/stock and conservative delivery answers. |
| FR-1.4 Negotiation | Candidate | `api/services/sales_pricing.py`, `test_sales_negotiation.py`; code enforces discount cap and each floor. |
| FR-1.5 Details and explicit confirmation | Candidate | `api/services/sales_contacts.py`, `test_sales_contacts.py`; explicit labeled contact collection, encryption and stale-profile/quote checks. |
| FR-1.6 Profile/history/preferences/risk notes | Candidate | `api/services/sales.py`, `test_sales_context.py`; bounded, customer/tenant-bound history and factual risk codes; takeover replies now encrypted with configured vault. |
| FR-1.7 Seller handoff | Candidate | `test_conversation_takeover.py`; requested/policy/abuse/uncertain handoff and pause/resume race guards; full client usability acceptance pending. |
| FR-2.1 Receipt fields/confidence | Candidate | `api/receipt_observations.py`, `test_receipt_observations.py`; encrypted extended observations and per-field confidence. Actual extraction accuracy unmeasured. |
| FR-2.2 CSV and SMS/wallet import | Partial | Deterministic preview/confirmation and queued AI merchant preview exist (`api/services/advisory.py`); new AI preview client integration/acceptance still needs handback. |
| FR-2.3 Deterministic reconciliation | Candidate | `api/services/reconciliation.py`; synthetic rules/ledger evaluation 60/60, separate from extraction accuracy. |
| FR-2.4 Duplicate detection | Candidate | `api/services/payments.py`, image hashes/perceptual signals; no general forgery guarantee. |
| FR-2.5 Advisory tamper signals | Partial | Typed advisory flags cannot verify; benchmark corpus/scorer exists, actual tamper precision/recall unmeasured. |
| FR-2.6 Holds/explanations | Candidate | `api/services/payments.py`, `findings.py`; merchant evidence/allocation gates remain deterministic. |
| FR-2.7 Clarification and approval | Simulated candidate | `api/services/operations.py`, web/native draft screens; per-seller simulated send capability must be configured, no external send. |
| FR-2.8 Reinvestigation | Candidate | Durable investigation scheduling; actual worker execution/configuration remains deployment acceptance. |
| FR-2.9 Allocation conservation | Candidate | `api/domain/state.py`, `api/services/payments.py`; unit/property/concurrency coverage, current full emulator gate blocked. |
| FR-2.10 Owner reconsideration | Candidate | `api/PAYMENT_OVERRIDE.md`, `api/CLAIM_REVIEW.md`; no mark-paid bypass. |
| FR-3.1 Linked evidence graph | Candidate | `api/services/graph.py`, `graph_events.py`; factual entities and decisions. |
| FR-3.2 Business-wide graph queries | Candidate | Tenant-bound order/reference APIs and web/native evidence explorer. |
| FR-3.3 Node-link/explanation view | Candidate | `web/src/components/evidence-map.tsx`, `mobile/src/components/EvidenceMap.tsx`; complete client accessibility acceptance pending. |
| FR-3.4 Graph provenance/time | Candidate | `api/domain/graph.py`, `graph_events.py`. |
| FR-4.1 Product/variant stock | Candidate | Catalog links and independent variant inventory; `test_backend_owned_features.py`. |
| FR-4.2 Reserve/cancel/expiry | Candidate | `api/services/commerce.py`, `reservation_worker.py`; deployed expiry execution is separately unverified. |
| FR-4.3 Oversell prevention | Candidate | Transactional service and concurrency/property tests; current emulator revalidation blocked. |
| FR-4.4 Low-stock thresholds | Candidate | `api/services/insights.py` and inventory clients. |
| FR-4.5 Restock and explanation | Partial | Code-owned quantities plus queued qualitative AI explanation; new advisory UI integration/model acceptance pending. |
| FR-5.1 Packing/shipping preparation | Candidate | Encrypted contact review, web packing-slip printing, native user-controlled sharing; no real shipping label. |
| FR-5.2 Courier adapter | Simulated candidate | `api/adapters/courier.py`; deterministic labeled local booking. No live couriers connected. |
| FR-5.3 Shipment progression/times | Simulated candidate | `test_workflow_adapters.py`; approval/dispatch/delivery timestamps, idempotent transitions. |
| FR-5.4 Dispatch approval guard | Candidate | `api/domain/state.py`, `test_approval_policy.py`; current evidence, ledger and independent human approval required. |
| FR-6.1 Multilingual voice/text copilot | Partial | Seller voice-question intake/review and bounded read-only AI classification exist; new advisory client integration, model/device acceptance pending. |
| FR-6.2 Questions from records | Candidate | Fixed read-only reports and PKT date scopes; no arbitrary tool/tenant selection. |
| FR-6.3 Code-owned cited numbers | Candidate | `api/services/copilot.py`, `advisory.py`; model classifies, code computes answers/citations. |
| FR-6.4 Daily text/spoken summary | Candidate | DailyBrief/Speak components and deterministic summary; installed Urdu voices/device behavior require acceptance. |
| FR-6.5 Visual business metrics | Candidate | Dashboard charts consume code-computed metrics. |
| FR-7.1 Seller workspace | Candidate | Existing web/native orders, reviews, catalog, imports, approval queues; client handback pending. |
| FR-7.2 Live activity | Candidate | Authenticated fetch/SSE with bounded parsing/reconnect, web/native LiveActivity; live deployment acceptance pending. |
| FR-7.3 Filterable append-only audit | Candidate | Tenant-scoped audit filters and safe state fingerprints; no audit-edit/delete route. Full interaction/accessibility review pending. |
| FR-7.4 Phone usability | Partial acceptance | Responsive web/native sources exist. Installed older APK/user report is not current device acceptance. |
| FR-8.1 Channel interfaces | Candidate | `api/adapters/channel.py`; scoped inbound/outbound contracts, network-free delivery receipt. |
| FR-8.2 Concurrent simulator/modalities | Simulated candidate | Multiple customer conversations and text/photo/voice paths; full device/audio acceptance pending. |
| FR-8.3 Optional WhatsApp | Absent/optional | No live provider connection or sandbox credentials/contracts; Instagram also unconnected. No fake integration claim. |
| FR-8.4 Simulation labels/docs | Candidate | `docs/SIMULATIONS.md` now exists; account activation/deployed config must be checked separately. |
| FR-9.1 Firebase auth/roles | Candidate | Existing Firebase auth and server-side owner/staff checks. |
| FR-9.2 Tenant isolation | Candidate | Scoped repo/auth/storage; negative tests exist, current full emulator gate blocked. |
| FR-9.3 Business settings | Partial/conservative | Floors/discount/TTL/time window/language/thresholds and owner-only approval policies exist. Amount mismatches are not configurable verification bypasses; exact coverage remains mandatory. |
| FR-9.4 Catalog/photos/variants | Candidate | Backend links and client editors exist; complete client interaction/error acceptance pending. |
| FR-10.1 Urdu/English RTL | Partial | Translation/RTL sources exist; complete new-screen text and RTL acceptance await Antigravity. |
| FR-10.2 Accessible voice/spoken summary | Partial acceptance | Recording/question review/TTS sources exist; actual device permission/lifecycle/voice availability acceptance pending. |
| FR-10.3 Accessibility | Partial | Labels/focus/reduced-motion/touch work exists; no complete current WCAG AA/axe/manual acceptance claim. |

## Open validation and privacy findings

- Full backend/HTTP and Firestore gates are blocked by localhost socket behavior
  in this session. Targeted offline passes are not replacements for those gates.
- Current extraction report is explicitly incomplete, 0/32 evaluated. No model
  ran; voice recordings are not in the synthetic extraction corpus yet.
- New seller replies are encrypted when the vault is configured; older plaintext
  histories are not automatically migrated by this change. Production construction
  already requires an explicit customer-data encryption key.
- A pure read-only legacy reply migration planner now prepares scoped encrypted
  replacements for review; it has no writer or credentials and has not migrated
  stored data. See `api/REPLY_MIGRATION.md` and `legacy-reply-planning.md`.
- Textual financial-identifier minimization now covers supported IBAN forms in
  sales/preferences/catalog and copilot questions. Seller voice review preserves
  explicit report dates; qualitative restock commentary has expanded numeric and
  EN/Urdu/Roman Urdu word guards. These are bounded safeguards, not complete PII
  detection or semantic truth verification. See current continuation evidence.
- Fresh web verification failed on the client-owned whatsapp/simulator fixture
  at `web/src/test/client-interactions.test.tsx:262`. Mobile types/lint passed but
  Jest had 3 failed/39 passed, involving VoiceIntake listener cleanup. Antigravity
  handback remains absent; no combined client gate pass is claimed.
- Local retention candidate now tombstones expired inactive reply histories and
  <=100 historical conversation replay snapshots per conversation, at most one
  conversation per plan. Tenant/version/batch regressions and memory integration
  pass; real Firestore acceptance remains blocked. Active histories, overflow
  requiring operator review, legacy encryption migration and backup/derived-data
  retention still prevent a complete privacy/real-user readiness claim. Audit
  metadata remains append-only. See `evidence/tasks/reply-retention.md`.
- No fresh APK, deployment, independent release review, live-model/device result
  or submission confirmation is established here. See `docs/RELEASE.md`.
