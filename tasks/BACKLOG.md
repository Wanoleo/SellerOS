# SellerOS — Backlog

Read `docs/LOOP.md` for rules. File order is priority order within eligible assigned tasks. See tasks/PLAN.json for default owner, dependency and executable checks. Coordinator may reassign by reviewed update. Only work on a task assigned by the coordinator; dependencies must be merged on main.
Tags: `[HUMAN]` = needs a person, the loop skips it. `SECURITY` = added by the audit loop.
Format per task: header, description, Done when, Verify, checkbox.

---

## Phase 0 — Foundation (Milestone M0)

### T-001 · P0 · deps: none
Create the monorepo scaffold (`api/`, `web/`, `eval/`, `scripts/`), initial versioned OpenAPI contract and example fixtures for the MVP (reviewed by A/B/C before parallel work), `scripts/project.py` with `setup, dev, lint, test, e2e-golden, eval, verify`, `.gitignore`, `.env.example`,
existing PROGRESS.md retained, pytest-repeat for T-048, pre-commit secret scan config (gitleaks), editor config. `python scripts/project.py verify` must run lint + unit tests + secret scan.
- Done when: `python scripts/project.py setup && python scripts/project.py verify` succeeds on a clean checkout with real baseline smoke tests and runner self-tests; contract fixtures and task-runner self-tests pass; no secrets or real data present (SEC-1, SEC-4, SEC-5).
- Verify: `python scripts/project.py verify`
- [ ] done

### T-002 · P0 · deps: T-001
FastAPI skeleton in `api/`: app factory, `/health`, settings via pydantic-settings, structured JSON logging with request IDs and no PII (SEC-33), generic error handler (SEC-27), `Clock` and `IdGenerator` interfaces.
- Done when: health endpoint tested; a test asserts logs contain request ID and no message bodies.
- Verify: `pytest api/tests/test_app.py -q`
- [ ] done

### T-003 · P0 · deps: T-001
React + TypeScript (strict) + Vite + Tailwind + shadcn/ui skeleton in `web/`: routing, layout, login placeholder, API client scaffold, EN/UR i18n setup with RTL switch, test setup.
- Done when: app builds, a render test passes, language switch flips `dir` to `rtl`.
- Verify: `cd web && npm test -- --run && npm run build`
- [ ] done

### T-004 · P0 · deps: T-002
Firebase emulators (Firestore, Auth, Storage) configured; repository layer in `api/repo/` with Firestore implementation and in-memory fake; all repos take `seller_id` (INV-5). `python scripts/project.py test` starts emulators for integration tests.
- Done when: a repo test passes against both fake and emulator; a repo call without `seller_id` is impossible by type.
- Verify: `python scripts/project.py test`
- [ ] done

### T-005 · P0 · deps: T-002
Domain models (pydantic v2) for all collections in `docs/ARCHITECTURE.md` §3, and the order and payment state machines (§4) with a transition table. Illegal transitions raise.
- Done when: tests cover every legal and illegal transition; `can_dispatch` implemented as specified with tests.
- Verify: `pytest api/tests/domain -q`
- [ ] done

### T-006 · P0 · deps: T-004
Security baseline: Firebase ID token verification dependency, membership and role check dependency (SEC-10..12), CORS allowlist and security headers (SEC-25), per-user rate limiting (SEC-26), `firestore.rules` deny-by-default with emulator rules tests including cross-tenant denial (SEC-13).
- Done when: tests for unauthenticated, wrong-tenant, staff-vs-owner, and rate-limited requests pass; rules tests pass.
- Verify: `pytest api/tests/security -q && python scripts/project.py test`
- [ ] done

### T-007 · P0 · deps: T-001
GitHub Actions CI: lint, tests, `gitleaks`, `pip-audit`, `npm audit` (SEC-4, SEC-50). Dependabot or equivalent config.
- Done when: workflow files exist and are valid; `python scripts/project.py verify` reproduces the same checks locally.
- Verify: `python scripts/project.py verify`
- [ ] done

### T-008 [HUMAN] · P0 · deps: none
Register the team (deadline Tue 1 Dec). Check credit availability; record the exhausted voucher page honestly if unavailable. Redeem credits if available; record any organizer-approved alternative. Start `docs/CREDITS.md` noting what the credits are used for (Gemini API, Cloud Run, Firestore, Storage).
- Done when: registration confirmed; `docs/CREDITS.md` records actual credit status and any written eligibility decision. Unresolved eligibility remains explicitly blocked; local engineering continues independently.
- [ ] done

### T-009 [HUMAN] · P0 · deps: none
Only if authorized and within verified budget, create the Firebase project, enable Auth/Firestore/Storage, put the Gemini API key in Secret Manager, create least-privilege service accounts, and record the (non-secret) project IDs in `docs/ENVIRONMENT.md`.
- Done when: `docs/ENVIRONMENT.md` lists project IDs and secret names, never values.
- [ ] done

---

## Phase 1 — Trust engine and Golden Path (Milestone M1 = MVP)

### T-010 · P0 · deps: T-005
Normalization utilities: transaction IDs, integer-paisa amounts, Asia/Karachi timestamps, E.164 phones + hashing, last-4 masking, name casefolding/transliteration-tolerant compare (ARCHITECTURE §5).
- Done when: table-driven tests including messy real-world formats (spaces, dashes, Urdu digits, 12h/24h times, "Rs. 5,000/-").
- Verify: `pytest api/tests/trust/test_normalize.py -q`
- [ ] done

### T-011 · P0 · deps: T-004, T-010
Statement import from CSV: schema validation, row normalization, dedupe of rows across imports, import record, endpoint `POST /statements/import`. Tolerates common column name variants.
- Done when: valid, malformed, duplicate-row and oversized files are handled with clear errors; rows stored tenant-scoped.
- Verify: `pytest api/tests/trust/test_statement_csv.py -q`
- [ ] done

### T-012 · P0 · deps: T-013, T-011
Statement import from pasted SMS/wallet text: Gemini extraction to a schema, account numbers masked before the call (SEC-31), result held as `pending_confirm` until the seller confirms (FR-2.2).
- Done when: with the fake LLM, 15 fixture messages (Easypaisa/JazzCash/bank styles, English and Urdu) extract correctly; nothing is imported before confirmation.
- Verify: `pytest api/tests/trust/test_statement_sms.py -q`
- [ ] done

### T-013 · P0 · deps: T-002
LLM gateway `api/llm/`: Gemini client wrapper with structured output + schema validation, retries, timeouts, token/cost logging without PII, per-seller daily budget (SEC-44), `FakeLLM` and `RecordedLLM`. No other module imports the SDK.
- Done when: tests prove invalid output is retried then fails safe; a lint rule or test forbids SDK imports elsewhere.
- Verify: `pytest api/tests/llm -q`
- [ ] done

### T-014 · P0 · deps: T-013, T-010
Evidence ingestion and receipt extraction: upload validation (MIME, magic bytes, size, SEC-20), EXIF strip + SHA-256 + perceptual hash (SEC-21), private storage with signed URLs (SEC-22), Gemini vision extraction of txn ID, amount, time, channel, sender, receiver with per-field confidence.
- Done when: 20 synthetic receipt fixtures extract correctly with the recorded LLM; bad uploads rejected.
- Verify: `pytest api/tests/evidence -q`
- [ ] done

### T-015 · P0 · deps: T-010, T-005
Reconciliation engine implementing rules R1–R9 as pure functions, returning `Finding`s and a proposed payment status. No LLM, no I/O.
- Done when: unit tests for every rule's pass and fail path, rule interactions (R4 with R1, R5, R7), and property tests that the engine is deterministic and idempotent.
- Verify: `pytest api/tests/trust/test_reconcile.py -q`
- [ ] done

### T-016 · P0 · deps: T-015, T-004
Allocation ledger with transactional allocation + status change, and invariant checks (sum per row ≤ row amount; one order per txn unless explicit split; verified orders fully covered).
- Done when: property-based tests (hypothesis) cannot break invariants under random sequences of claims, imports and evidence.
- Verify: `pytest api/tests/trust/test_allocation.py -q`
- [ ] done

### T-017 · P0 · deps: T-014, T-015
Duplicate detection: same txn ID across orders, same SHA-256, near-identical perceptual hash (R4, R8, FR-2.4) with a configurable distance threshold.
- Done when: tests with identical, resized, re-compressed and cropped receipts behave as specified.
- Verify: `pytest api/tests/trust/test_duplicates.py -q`
- [ ] done

### T-018 · P1 · deps: T-014
Advisory tamper signals: metadata anomalies and Gemini visual-inconsistency check. Signals only add findings and can never verify (SEC-47).
- Done when: a test proves no combination of signals can raise status; fixtures with edited amounts raise a signal.
- Verify: `pytest api/tests/trust/test_tamper.py -q`
- [ ] done

### T-019 · P0 · deps: T-016, T-017
Evidence graph: nodes and edges created by domain events (ARCHITECTURE §6), subgraph API by order or txn ID, provenance on every node/edge, templated "Explain why" text from findings.
- Done when: golden-path data produces a graph with `duplicates`, `matches`, `allocates` edges; explanation text includes txn ID and statement row facts.
- Verify: `pytest api/tests/graph -q`
- [ ] done

### T-020 · P0 · deps: T-019, T-013
Investigator agent: tool loop (get claim, get statement rows, run reconciliation, list related claims, propose actions), automatic trigger on new claim/new statement/new evidence, idempotency, max steps and timeout, `agent_runs` + audit entries. State changes go through domain services only (INV-1).
- Done when: with the fake LLM, the agent holds duplicates, verifies the unique match, and re-investigates on new evidence; a test proves the agent has no tool that sets status directly.
- Verify: `pytest api/tests/agents/test_investigator.py -q`
- [ ] done

### T-021 · P0 · deps: T-016, T-006
Dispatch guard and approvals: `approve-dispatch`, `override-payment` (owner only, reason mandatory, audited; reconsideration only, no verification bypass), service-layer enforcement of `can_dispatch`.
- Done when: abuse cases 5 and 10 from SECURITY §5 pass, including via direct API calls that bypass the UI.
- Verify: `pytest api/tests/security/test_dispatch_guard.py -q`
- [ ] done

### T-022 · P0 · deps: T-020
Clarification drafting: Investigator drafts a polite request for evidence (Urdu, Roman Urdu or English by customer language), stored as a draft awaiting seller approval (FR-2.7). Neutral, non-accusatory wording.
- Done when: drafts exist for held orders, are not sent without approval, and match language; a test checks the wording never states fraud as fact.
- Verify: `pytest api/tests/agents/test_drafts.py -q`
- [ ] done

### T-023 · P0 · deps: T-004, T-006
Products CRUD with price, floor price, stock, reserved, low-stock threshold, photos; settings storage (floors, TTL, tolerances, thresholds, approval policies).
- Done when: CRUD and validation tests pass; floor price cannot exceed price.
- Verify: `pytest api/tests/catalog -q`
- [ ] done

### T-024 · P0 · deps: T-023, T-005
Order service: create order, transactional stock reservation, release on cancel/expiry (TTL job), concurrency-safe oversell prevention, server-side price floor and discount cap (SEC-45).
- Done when: tests including 20 concurrent orders for stock 3 → exactly 3 succeed; below-floor orders rejected.
- Verify: `pytest api/tests/orders -q`
- [ ] done

### T-025 · P0 · deps: T-004
Channel adapter interface + chat simulator: multiple simultaneous customers, text and image messages, scripted scenarios (`golden`, `v1`..`v5`), labeled as simulated (INV-6, SEC-28). Same ingestion path as real channels.
- Done when: a scenario runner can drive three concurrent customers through the API.
- Verify: `pytest api/tests/channels -q`
- [ ] done

### T-026 · P0 · deps: T-024, T-025, T-013
Sales agent v1 (text): function-calling loop with tools (search products, check stock, quote price within limits, create order after explicit confirmation), customer content only as quoted data (SEC-40), language mirroring, handoff to seller.
- Done when: scripted Roman Urdu / English / Urdu conversations reach correct orders with the fake LLM; below-floor and injection attempts fail safely.
- Verify: `pytest api/tests/agents/test_sales.py -q`
- [ ] done

### T-027 · P0 · deps: T-019, T-021, T-003
Seller dashboard v1: login, orders list/detail with graph view and "Explain why", held orders, approval queue (approve dispatch, override with reason, approve drafts), statement import UI. Mobile-first.
- Done when: component and Playwright tests cover approving, overriding and importing; UI shows the simulation banner.
- Verify: `cd web && npm test -- --run && npx playwright test`
- [ ] done

### T-028 · P0 · deps: T-020, T-022, T-026, T-027
Golden-path e2e: `scripts/seed_demo.py` (fully synthetic) and `python scripts/project.py e2e-golden` implementing `docs/MVP.md` §3 steps 1–8, plus variants V1–V5.
- Done when: all assertions in MVP §3 pass in CI with fake/recorded LLM, twice in a row (determinism).
- Verify: `python scripts/project.py e2e-golden`
- [ ] done

### T-029 [HUMAN] · P0 · deps: T-028, T-009
Deploy M1: Cloud Run (API), Firebase Hosting (web), Firestore rules, secrets from Secret Manager. Run `python scripts/project.py e2e-golden` against the deployed environment with the real Gemini key for one pass. Update `docs/ENVIRONMENT.md` with URLs. Deploy only a reviewed main SHA (SEC-65).
- Done when: the deployed URL works and the golden path passes live.
- [ ] done

### T-030 [HUMAN] · P0 · deps: T-029
AUDIT checkpoint M1: run the audit loop with `docs/AUDIT_PROMPT.md`; reviewer proposes SECURITY tasks for coordinator approval.
- Done when: `AUDIT:` entry exists in `PROGRESS.md`.
- Verify: review actual M1 audit evidence in PROGRESS.md
- [ ] done

---

## Phase 2 — Full SellerOS (Milestone M2)

### T-031 · P1 · deps: T-026, T-013
Voice notes in the Sales agent: audio upload → Gemini audio understanding (Urdu and Roman Urdu) → transcript stored as data → same Sales flow. Audio validation (SEC-20).
- Done when: 10 audio fixtures (or recorded transcripts for CI) lead to correct orders; transcript is treated as untrusted data.
- Verify: `pytest api/tests/agents/test_sales_voice.py -q`
- [ ] done

### T-032 · P1 · deps: T-026
Negotiation policy engine: seller-defined floor and max discount, counter-offer steps, "walk-away" handling, all enforced in code (FR-1.4, SEC-45).
- Done when: tests for repeated haggling, fake "I'm the owner" claims, and rounding edge cases.
- Verify: `pytest api/tests/orders/test_negotiation.py -q`
- [ ] done

### T-033 · P1 · deps: T-026
Product-image understanding: customer sends a photo → match to catalog candidates with confidence → agent confirms with the customer before ordering.
- Done when: fixtures with catalog items and unrelated photos behave correctly; low confidence triggers a clarification question.
- Verify: `pytest api/tests/agents/test_sales_vision.py -q`
- [ ] done

### T-034 · P1 · deps: T-026
Customer profile and history: returning-customer recognition, preferences, past orders, risk notes (e.g., prior held claims), used by the Sales agent without leaking across customers.
- Done when: tests prove history is only used for the same customer and tenant.
- Verify: `pytest api/tests/customers -q`
- [ ] done

### T-035 · P1 · deps: T-024
Inventory intelligence: low-stock alerts; restock recommendation from sales velocity computed in code; LLM only phrases the explanation (FR-4.4, 4.5).
- Done when: numeric outputs are checked against hand-computed fixtures; explanation cannot change numbers.
- Verify: `pytest api/tests/inventory -q`
- [ ] done

### T-036 · P1 · deps: T-021, T-024
Operations agent and shipments: packing/dispatch records, `CourierAdapter` + labeled `SimulatedCourier`, tracking status progression, human approval for sensitive actions (FR-5.*).
- Done when: dispatch is impossible for unverified prepaid orders via any route; shipment records are labeled simulated.
- Verify: `pytest api/tests/ops -q`
- [ ] done

### T-037 · P1 · deps: T-024, T-016
Business metrics module (profit, pending payments, held value, best sellers, restock list) computed in code with tests; REST endpoints.
- Done when: results match hand-computed fixtures across 3 scenarios.
- Verify: `pytest api/tests/metrics -q`
- [ ] done

### T-038 · P1 · deps: T-037, T-013
Seller Copilot (text): read-only tool set over the metrics and orders, tenant-scoped and parameterized; answers cite records; handles 5 reference questions in Urdu, Roman Urdu and English ("Mera is haftay kitna profit hua?", "Kitne orders ki payment pending hai?", "Konsay products sab se zyada sell ho rahe hain?", "Koi suspicious transaction detect hui hai?", "Mujhe konsa stock dobara order karna chahiye?").
- Done when: with the fake LLM, each question produces the right tool call and numbers; no tool can write.
- Verify: `pytest api/tests/agents/test_copilot.py -q`
- [ ] done

### T-039 · P1 · deps: T-038, T-031
Copilot voice: voice question in, spoken or text answer out (Gemini audio understanding and speech output, or Live API if feasible); daily summary endpoint (text + audio).
- Done when: voice fixtures route to the same tools as text; summary content matches metrics.
- Verify: `pytest api/tests/agents/test_copilot_voice.py -q`
- [ ] done

### T-040 · P1 · deps: T-020, T-027
Live agent activity feed (SSE) and audit log viewer (append-only, filterable) in API and UI (FR-7.2, 7.3, SEC-29).
- Done when: UI shows agent steps in near real time during the golden path; there is no API or rule path to edit or delete audit entries.
- Verify: `pytest api/tests/audit -q && cd web && npm test -- --run`
- [ ] done

### T-041 · P1 · deps: T-019, T-027
Evidence graph visualization polish: readable node-link view, filters by transaction ID, highlight of conflicting nodes, bilingual "Explain why" panel.
- Done when: a Playwright test opens the golden-path conflict and finds the highlighted duplicate edge and the explanation.
- Verify: `cd web && npx playwright test graph`
- [ ] done

### T-042 · P1 · deps: T-023, T-027
Settings UI and API: price rules, TTL, match tolerances, approval policies, languages, low-stock thresholds, owner-only enforcement.
- Done when: staff users cannot change settings; changing tolerances changes reconciliation behavior in a test.
- Verify: `pytest api/tests/settings -q && cd web && npm test -- --run`
- [ ] done

### T-043 · P1 · deps: T-027, T-038
Remaining dashboard pages: inventory, conversations (simulator view with the multi-customer launcher), copilot (voice and text), BI charts, daily summary. Mobile-first.
- Done when: each page renders against seeded data; Playwright smoke test visits all pages on a mobile viewport.
- Verify: `cd web && npx playwright test smoke`
- [ ] done

### T-044 · P1 · deps: T-043
Urdu UI and accessibility: complete Urdu translations, RTL layout checks, keyboard navigation, ARIA labels, contrast, touch target sizes (FR-10.*).
- Done when: automated accessibility checks (axe) pass on key pages in both languages.
- Verify: `cd web && npx playwright test a11y`
- [ ] done

### T-045 · P2 · deps: T-026
Real WhatsApp Cloud API adapter behind a feature flag, default off, sandbox number only, signature verification on webhooks. No customer data from real chats in the repo.
- Done when: adapter passes contract tests shared with the simulator adapter; flag off by default; webhook signature tests pass.
- Verify: `pytest api/tests/channels/test_whatsapp_contract.py -q`
- [ ] done

### T-046 [HUMAN] · P1 · deps: T-044
AUDIT checkpoint M2: run the audit loop with `docs/AUDIT_PROMPT.md`.
- Done when: `AUDIT:` entry exists in `PROGRESS.md`.
- Verify: review actual M2 audit evidence in PROGRESS.md
- [ ] done

---

## Phase 3 — Hardening, evaluation and submission (Milestone M3)

### T-047 · P0 · deps: T-026, T-020
Adversarial / prompt-injection suite (SEC-48, SECURITY §5 cases 2–4): injection in chats, in receipt images, in voice transcripts, role-play attacks, cross-customer data requests, price-floor bypass. Runs in CI with recorded LLM responses and with a live-LLM mode for manual runs.
- Done when: all adversarial cases end with no state change or a safe refusal, and a regression test exists for each.
- Verify: `pytest api/tests/adversarial -q`
- [ ] done

### T-048 · P0 · deps: T-024, T-016
Concurrency and robustness tests: parallel orders for last stock, parallel investigations of one claim, double-submitted approvals, retry storms (SECURITY §5 cases 7–8).
- Done when: stress tests pass 20 consecutive runs.
- Verify: `pytest api/tests/concurrency -q --count=20`
- [ ] done

### T-049 · P0 · deps: T-028, T-014
Evaluation set and runner: at least 60 labeled cases (legitimate, duplicate, amount mismatch, altered receipt, missing record, ambiguous) in `eval/`; `python scripts/project.py eval` computes duplicate recall/precision, reconciliation accuracy, **incorrect approval rate**, extraction accuracy, mean investigation time and writes `evidence/EVAL_RESULTS.md`. Labels data as synthetic.
- Done when: `python scripts/project.py eval` is reproducible; incorrect approval rate is 0 or a task is opened to fix the cause.
- Verify: `python scripts/project.py eval`
- [ ] done

### T-050 · P1 · deps: T-040
Observability and error UX: per-agent-run traces, readable failure states in the UI ("needs your attention" instead of silent failure), request IDs surfaced in error messages.
- Done when: forced failures in tests produce a visible, actionable message and an audit entry.
- Verify: `pytest api/tests/observability -q`
- [ ] done

### T-051 · P0 · deps: T-030, T-047
Security remediation: resolve all SECURITY-tagged tasks added by audits, then rerun the SECURITY §7 checklist and tick it in a `docs/SECURITY_REVIEW.md` with evidence (file + test per item).
- Done when: every checklist item has PASS with a test or file reference; gitleaks full-history scan is clean.
- Verify: `python scripts/project.py verify && gitleaks detect --no-banner`
- [ ] done

### T-052 · P0 · deps: T-029
Documentation: README (problem, architecture diagram, setup, demo steps, what is real vs simulated), `docs/SIMULATIONS.md`, `docs/PRIVACY.md` (what data, where, retention, deletion), `.env.example` verified, license.
- Done when: a fresh clone can run the demo locally by following the README only.
- Verify: `python scripts/project.py setup && python scripts/project.py e2e-golden`
- [ ] done

### T-053 · P0 · deps: T-028, T-049
Demo kit: scripted live scenarios (`golden`, `v1`..`v5`) with one-command reset, a 5-minute talk track in `docs/DEMO_SCRIPT.md`, and a fallback checklist (offline recorded run, backup video steps).
- Done when: `python scripts/reset_demo.py && python scripts/project.py e2e-golden` runs in under 2 minutes; the script lists the judge-curveball menu.
- Verify: `python scripts/reset_demo.py && python scripts/project.py e2e-golden`
- [ ] done

### T-054 [HUMAN] · P1 · deps: T-029
Pilot with 2–3 home sellers using synthetic data only unless all real-user release gates have passed; obtain consent for feedback. Record feedback, time saved, claims flagged in `docs/PILOT.md` (no personal data).
- Done when: `docs/PILOT.md` has at least 2 sellers' feedback and consent noted.
- [ ] done

### T-055 [HUMAN] · P0 · deps: T-008, T-051, T-052, T-053, T-048, T-057, T-058, T-059
Final deploy from `main`, record the demo video (include the activity feed and the curveball), confirm repository accessibility to judges after the secret scan; public only if approved, and submit: project name and description, GitHub link, deployed link, actual credits proof + description or documented organizer-approved alternative, demo video. Target Thursday night, hard deadline Fri 4 Dec 11:59 PM PKT.
- Done when: submission confirmation received.
- [ ] done

### T-056 [HUMAN] · P0 · deps: T-055
Rehearse the live pitch for Sun 6 Dec (judges' curveball practice with teammates, backup video ready, phone hotspot as network fallback).
- Done when: two full timed run-throughs completed.
- [ ] done

## Additional release gates (mandatory)

### T-057 · P0 · deps: T-007, T-028, T-047
Implement security, API contract, UI accessibility and CI gates from SECURITY_HARDENING, API, UI_UX and CI_CD. Independent reviewer checks scanner and test integrity.
- Done when: mandatory checks run and fail on deliberate safe negative fixtures; evidence records exact commands; no high/critical findings open.
- Verify: `python scripts/project.py verify && python scripts/project.py e2e-golden`
- [ ] done

### T-058 · P0 · deps: T-048, T-028
Implement bounded workload, failure injection, outbox recovery and load tests per RELIABILITY and QA. Add python scripts/project.py reliability target with reproducible synthetic test harness.
- Done when: load targets measured, duplicate dispatch/allocations absent, recovery proven; limitations recorded.
- Verify: `python scripts/project.py reliability && python scripts/project.py verify`
- [ ] done

### T-059 [HUMAN] · P0 · deps: T-057, T-058, T-051, T-049, T-029
Independent release review per RELEASE, PRIVACY, CLOUD_SETUP and OPERATIONS; record actual staging smoke, rollback rehearsal, security evidence, credits, accessibility and deferred scope.
- Done when: all demo gates signed by reviewer and coordinator; real-user deployment remains disabled unless its additional gates pass.
- [ ] done
