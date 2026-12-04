# SellerOS deadline work split — 4 December 2026

## Ownership reassigned by user

Later on 4 December the user explicitly answered **Take over client work now**
when asked to hand back Antigravity's web/native ownership. Codex now owns the
client implementation, tests, AI wiring, settings and combined checks as well as
backend/contracts. The original split below is historical; do not start concurrent
Antigravity edits against these files without a new coordinated assignment.
All pre-existing client work is preserved and improved in place. No deployment,
credentials, commit, push or destructive reset is authorized by this handback.

User requested this split before further feature implementation. Give this file
to Antigravity; creation does not mean Antigravity received or accepted the work.
Preserve the current local workspace and all uncommitted changes.

## Current baseline

Core payment reconciliation, allocation, duplicate detection, stock reservation,
explicit customer confirmation, tenant isolation and human dispatch approval exist.
Do not rebuild them. The coverage matrix dated 4 December is explicitly an OLD
pre-implementation baseline; many of its missing features have since been added.

New local candidates include multilingual bounded negotiation, product-photo
intake, customer/seller voice controls, spoken summaries, SMS review, encrypted
checkout contacts/chat storage, customer preferences/purchases, takeover/resume
and handoff, receipt observations, evidence explorers, live activity, draft review,
photo/variant editors, packing, simulated adapters and shipment timestamps.
Latest additions still need combined regression and deployment; source presence
does not mean release-ready. Improve existing components rather than replace them.

## Remaining work and ownership

| Remaining work | PRD | Owner |
|---|---|---|
| LLM-assisted merchant SMS/wallet-text extraction, masked inputs, validated pending preview and explicit confirmation; preserve deterministic fallback | FR-2.2 | Codex |
| Broader read-only copilot interpretation and LLM restock explanations; code owns quantities, financial numbers, dates and citations | FR-4.5, FR-6.1–6.3 | Codex |
| Finish customer memory/risk-note behavior and handoff backend; encrypted replay/restart, stale profile/quote, pause races and Firestore parity tests | FR-1.5–1.7 | Codex |
| Finish voice-question/receipt-observation authorization, encryption, retention tests and generated API contracts | FR-2.1, FR-6.1, FR-10.2 | Codex |
| Resolve configurable approval-policy and amount-tolerance scope conservatively; never weaken exact allocation or human dispatch approval | FR-9.3 | Codex |
| Finish channel/courier adapter contracts and simulation tests; timestamp/idempotency coverage; network adapters must use an outbox outside transactions | FR-5.2–5.3, FR-8.1–8.4 | Codex |
| Complete web/native feature usability: discoverable handoff reason/resume, receipt confidence review, corrected voice transcript before asking, contact review, shipment timestamps and packing | FR-1, FR-2.1, FR-5, FR-6 | Antigravity |
| Finish loading/error/empty/retry states for SMS confirmation, drafts, photo/variant management, graph, audit and copilot; wire only established contracts | FR-2, FR-3, FR-7, FR-9.4 | Antigravity |
| Complete English/Urdu strings and RTL across new forms/help/validation/status text | FR-10.1 | Antigravity |
| Accessibility: keyboard/focus/dialogs, labels/live announcements, contrast, touch targets, font scaling, reduced motion and phone overflow | FR-7.4, FR-10.3 | Antigravity |
| Client interaction tests, including recording permission denial, background/unmount cleanup, upload retry/correction and sensitive action confirmation | FR-1.2, FR-10.2–10.3 | Antigravity |
| Labeled receipt/chat/voice extraction and advisory-tamper evaluation; clearly separate rules accuracy from measured model accuracy | PRD §9, FR-2.5 | Codex |
| Combined backend/client/security/emulator/browser checks, updated 50-FR matrix, current native export/APK and release handoff | All | Codex after client handback |

## Exclusive file boundaries

**Antigravity:** `web/src/`, client tests/browser tests, `mobile/app/`,
`mobile/src/`, `mobile/__tests__/`, client styles and translations.
API wrappers may consume established endpoints; do not invent APIs or weaken types.
Write results to `evidence/tasks/ANTIGRAVITY_RESULTS.md`.

**Codex:** `api/`, `shared/`, `eval/`, `scripts/`, backend/integration tests,
generated contracts, packaging/security config, final audit and release evidence.
`web/src/lib/contracts.ts` is generated and belongs to Codex despite its location.
Codex leaves Antigravity-owned client files alone during the parallel phase.

**Coordinate first:** dependencies/lockfiles, app/native configuration,
`mobile/android/`, root config and shared types. No credentials, signing changes,
production writes, cloud changes, commits, resets, cleans, pushes or deployments.
Do not edit protected PRD/architecture/security/MVP/loop documents.

## Contract handshake and acceptance

1. Start client cleanup/localization/accessibility against existing features now.
   The latest source and generated schema may temporarily differ in handoff fields;
   report the exact mismatch instead of hand-editing generated types.
2. Codex supplies regenerated API contracts before new advisory backend flows are
   wired. Only those dependent client tasks wait; existing feature work continues.
3. Run `npm.cmd run verify` in web and mobile, plus `npm.cmd run build` in web.
   Run configured browser tests and record desktop/narrow-phone results. Do not
   silently bypass failing contract checks or tests.
4. Hand back changed paths, completed features, exact commands/results, unresolved
   API needs and device limitations. Stop client edits for combined verification.
5. Codex runs backend baseline/emulators/security/evaluation and combined client
   gates. Avoid concurrent Gradle/emulator mutation during secret scans.

LLMs extract/explain only. Customer input stays untrusted data, numbers remain
code-computed, screenshots never verify payment, and dispatch requires separate
human approval. Never turn a succeeded background task into a verified-payment UI.
No live paid model/external provider calls in automated tests; use synthetic fakes.

## External / optional items

- Optional WhatsApp sandbox integration is default off. Actual WhatsApp/Instagram
  accounts and arbitrary courier providers are NOT connected: provider contracts,
  approved sandbox accounts and credentials were not supplied. Core PRD permits
  clearly labeled simulated channels/couriers; do not call simulations real.
- New APK packaging was blocked by uncached Android audio/document-picker
  dependencies. Installed APK predates current features.
- Last observed Hosting publish failed on expired Firebase CLI authentication.
  Current local work is not deployed-release evidence.
- Physical-device audio/camera/TTS/accessibility acceptance, actual model accuracy,
  pilot evidence, credits eligibility and submission assets need separate evidence.

## Paste to Antigravity

Work in D:\SellerOS. Read AGENTS.md and evidence/tasks/ANTIGRAVITY_HANDOFF.md.
Complete your assigned client functionality, Urdu/RTL, accessibility and client
tests. Preserve current uncommitted work, security behavior and simulation labels.
Improve existing components; no redesign/rewrite. Respect the exclusive paths and
contract handshake. Backend/shared/generated contracts/APK/release stay with Codex.
Return evidence/tasks/ANTIGRAVITY_RESULTS.md with exact files, features, tests and
blockers. Do not deploy, commit or change dependencies without coordination.
