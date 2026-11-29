# SellerOS — MVP and Milestones

**Important:** the full PRD is the roadmap. The MVP is the **first complete vertical slice**
that must exist and be deployed before anything else, so a submittable, demo-ready build exists early and every later feature
lands on a working product.

## 1. MVP definition (Milestone 1: "Golden Path")

The MVP is the demo scenario in PRD §8 running end to end, deployed, with real persistence and the real Trust Layer.

Included in the MVP:
- Auth, tenant-scoped data, product catalog with stock and floor prices
- Chat simulator with several simultaneous customers (text + receipt image)
- Sales agent v1 (text): conversation to confirmed order with price floor and stock reservation
- Receipt extraction (Gemini vision), statement CSV import, SMS text import with seller confirmation
- Trust engine rules R1–R9, allocation ledger, duplicate detection, dispatch guard
- Investigator agent: investigate, hold, request evidence, re-investigate on new evidence
- Evidence graph (data + basic view) and "Explain why" panel
- Seller dashboard: orders, held orders, approvals, statement import
- Audit log and basic activity feed
- Deployed on Cloud Run + Firebase Hosting with Firestore

Everything else (voice, inventory intelligence, ops agent, copilot, BI, full UI polish, Urdu/RTL, WhatsApp adapter, etc.)
is Milestone 2 roadmap and may be deferred after MVP and mandatory gates.

## 2. Milestones

| Milestone | Contents | Gate to pass | Target |
|---|---|---|---|
| M0 Foundation | Repo, tooling, CI, auth, tenancy, security baseline, credit status recorded separately | `python scripts/project.py verify` green; local foundation independent of T-008/T-009 | Sat 28 – Sun 29 Nov |
| **M1 MVP / Golden Path** | Section 1 above, deployed | `python scripts/project.py e2e-golden` passes locally and against the deployed environment | Mon 30 Nov – Tue 1 Dec |
| M2 Full SellerOS | Optional remaining PRD features (F1 voice/image/negotiation/memory, F4, F5, F6, F7 polish, F9, F10) | Feature tests pass; each feature demoed once | Tue 1 – Wed 2 Dec |
| M3 Hardening and submission | Security audit, injection suite, evaluation, concurrency tests, README, pilot, video | Security checklist and submission checklist complete | Thu 3 Dec; submit early Fri 4 Dec |

Registration deadline is **Tue 1 Dec** (a [HUMAN] task). The submission deadline is **Fri 4 Dec, 11:59 PM PKT**; aim to submit Thursday night.
If time runs out, do not claim incomplete functionality. Prioritize M1 and release gates; disable incomplete optional features. No loop guarantees completion.

## 3. Golden Path acceptance test (`python scripts/project.py e2e-golden`)

Setup (seed script `scripts/seed_demo.py`, fully synthetic data):
- Seller "Demo Bakery" with product "Chocolate Box" (price Rs. 5,000, floor Rs. 4,700, stock 10)
- Statement CSV with two credit rows: `TXN-A1` Rs. 5,000 and `TXN-B7` Rs. 5,000, with different sender names and times

Steps and assertions:
1. Three simulated customers (Ali, Sara, Bilal) each order one Chocolate Box via chat (mix of Roman Urdu and English). Assert: 3 orders `CONFIRMED`, stock reserved = 3.
2. Ali and Sara upload the same receipt image (transaction `TXN-A1`). Bilal uploads a receipt for `TXN-B7`. Assert: 3 payment claims extracted with correct fields.
3. Investigator runs. Assert:
   - Bilal's claim → `VERIFIED`, order `READY_FOR_APPROVAL`, one allocation for `TXN-B7`.
   - Ali and Sara → `CONFLICT` (duplicate claim R4), orders `HELD`, no allocations.
   - Evidence graph contains a `duplicates` edge between the two claims and a `matches` edge for Bilal.
   - "Explain why" text mentions the shared transaction ID and the statement row.
4. Assert drafts exist for clarification messages to Ali and Sara, not yet sent (awaiting seller approval).
5. Attempt to dispatch Ali's order (direct API call). Assert: refused by the dispatch guard.
6. **Curveball:** inject new evidence: Sara sends her sender name/last-4 matching the statement row for `TXN-A1`. Assert after re-investigation:
   - Sara's claim → `VERIFIED` with one allocation for `TXN-A1`; Ali's claim stays `CONFLICT`/`UNVERIFIED` with an updated explanation.
   - Allocation invariant holds (no row allocated beyond its amount).
   - Re-running the investigation with the same evidence changes nothing (idempotent).
7. Seller approves dispatch for Bilal and Sara. Assert: simulated courier booking created, labeled simulated; orders `DISPATCHED`.
8. Audit log contains every agent and human action, and logs contain no PII.

Variants (also automated, used for the live demo and as the judge-curveball menu):
- V1: new statement row arrives that matches Ali instead.
- V2: customer pays an amount that differs from the order total (R2).
- V3: receipt image altered to change the amount (statement mismatch plus advisory tamper signal).
- V4: statement not yet imported (R3 `UNVERIFIED`), then imported, then auto re-investigated.
- V5: prompt-injection text inside a receipt image and in chat (ignored, flagged).

## 4. Demo and pitch requirements

- A 5-minute live script (golden path + one curveball variant) with a rehearsed fallback and a recorded backup video.
- First 30 seconds: the problem (fake and reused payment screenshots, manual chats), then the live scenario.
- Show the agent activity feed during the investigation, not just the result.
- State openly: synthetic evaluation data, simulated courier and chat channel, human approval design, real pilot numbers if available.
- Metrics slide from `evidence/EVAL_RESULTS.md` (incorrect approval rate, duplicate detection, extraction accuracy).

## 5. Out of scope for this build (post-hackathon)

Real banking or wallet API integrations, multi-currency, marketplace for multiple sellers per customer, automated refunds, credit scoring.
