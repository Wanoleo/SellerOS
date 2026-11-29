# SellerOS — Product Requirements Document

Version 2.0 · Full product roadmap; release scope governed by RELEASE.md. P0 safety and core MVP are mandatory; defer optional features explicitly.

**Tagline:** Sell intelligently. Transact securely. Operate autonomously.

## 1. Summary

SellerOS is an agentic commerce operating system for small and home-based sellers who sell through
WhatsApp and Instagram in Pakistan. It runs the business lifecycle end to end: customer conversation
(Urdu, Roman Urdu, English, text, images, voice notes) → order → payment investigation → inventory →
fulfillment → business insight.

Its differentiator is the **Trust Layer**: a transaction integrity engine that investigates payment claims
across all evidence (receipts, chats, orders, merchant statements) and holds or releases orders based on
deterministic reconciliation, with a human approving anything sensitive.

## 2. Problem

- Sellers answer the same chat questions all day (price, availability, delivery) and lose sales when they cannot reply fast.
- Prepaid orders are paid through Easypaisa, JazzCash or bank transfer and "proven" with screenshots.
  Screenshots are easy to edit, reuse across orders, or fake. Sellers lose money and goods.
- Stock lives in the seller's head or a notebook, so items get oversold.
- Sellers have no clear view of profit, pending payments, best sellers or what to restock.
- Most tools are in English, need typing, and assume a desk. Sellers are phone-first and Urdu-first.

## 3. Users

| Persona | Description | Key needs |
|---|---|---|
| Seller-owner | Runs a home business (bakery, clothing, jewelry, skincare). Urdu-first, phone-first, low technical comfort. | Fewer manual chats, no payment fraud, simple answers by voice, clear daily summary. |
| Seller staff | Packs and dispatches orders. | What to pack, what is cleared for dispatch, tracking. |
| Customer | Chats on WhatsApp or Instagram. Never logs in. | Quick answers, easy ordering, polite payment follow-up. |
| Reviewer | Hackathon judge or pilot seller. | Understand the value in two minutes, see the agent investigate live. |

## 4. Goals and non-goals

**Goals**
- G1 Automate customer conversations through to a confirmed order, within seller-defined rules.
- G2 Prevent loss from reused, altered or unmatched payment proof, with explainable decisions.
- G3 Keep stock accurate and prevent overselling.
- G4 Run fulfillment safely: nothing unverified ships without human approval.
- G5 Give the seller a voice-first, Urdu-capable copilot over real business records.
- G6 Be deployed, secure and usable by real sellers (pilot), not only a demo.

**Non-goals**
- Not a payment processor. SellerOS never moves money and never holds bank credentials.
- Not an automated lending or credit-scoring product.
- Does not claim a screenshot proves payment. It states what evidence exists and what does not.
- Does not replace the seller's judgment. The owner can request reconsideration with a reason; verification still requires merchant evidence and allocation.

## 5. Product principles

1. Evidence over appearance. Nothing is "paid" because it looks paid.
2. The LLM reads and explains; code decides (INV-1 in AGENTS.md).
3. Humans approve consequential actions: dispatch, manual payment override, outbound messages that make commitments.
4. Explain every hold and every release in plain Urdu or English, with the evidence shown.
5. Honest about limits: statements can be late or incomplete; simulations are labeled.

## 6. Features and requirements

Requirement IDs (FR-x.y) are referenced by tasks. "Seller-defined" means configurable in settings (F9).

### F1 Autonomous Sales Agent

- FR-1.1 Converses in Urdu, Roman Urdu and English; replies in the customer's language.
- FR-1.2 Understands text, images (product photos) and voice notes (audio in, Urdu and Roman Urdu).
- FR-1.3 Answers product questions and checks real availability from inventory (never invents stock or prices).
- FR-1.4 Negotiates only within seller-defined floor price and max discount, enforced in code. The agent cannot go below the floor even if instructed by the customer.
- FR-1.5 Collects name, phone, address and payment mode (prepaid or COD), summarizes the order, and creates it only after the customer explicitly confirms.
- FR-1.6 Keeps conversation context and a customer profile and history (past orders, preferences, risk notes).
- FR-1.7 Hands off to the seller when it is unsure, when asked for something outside policy, or when a customer is abusive.
- Acceptance: given a Roman Urdu chat asking for a product, negotiating, and confirming, a correct order exists with the right items, price and reserved stock, and no price below the floor.

### F2 Trust Layer (Transaction Integrity Engine)

- FR-2.1 Extracts transaction ID, amount, timestamp, channel, sender name/last-4/phone and receiver from receipt images and text, with per-field confidence. Output is schema-validated.
- FR-2.2 Imports merchant records: statement CSV, pasted SMS or wallet text (LLM-extracted, then confirmed by the seller before import).
- FR-2.3 Reconciles each payment claim against merchant records using deterministic rules (`docs/ARCHITECTURE.md` §5).
- FR-2.4 Detects duplicate claims: same transaction ID across orders, same image hash, near-identical image (perceptual hash).
- FR-2.5 Raises advisory tamper signals (metadata, visual inconsistency). Advisory signals can only lower trust, never verify a payment.
- FR-2.6 Holds unverified or conflicting prepaid orders automatically and states why.
- FR-2.7 Decides what extra evidence is needed and drafts a polite request to the customer (Urdu, Roman Urdu or English). The seller approves sending.
- FR-2.8 Re-investigates automatically when new evidence arrives (new statement rows, new customer proof, seller input), idempotently.
- FR-2.9 Maintains an allocation ledger so one transaction (or part of one) is never allocated beyond its amount, and verifies this invariant after every change.
- FR-2.10 Owner can request reconsideration with a mandatory reason. Audit the request; only the deterministic engine can verify with matching merchant evidence and allocation.
- Acceptance: two orders claim the same transaction ID, one statement row exists. Both are held, none is verified, the explanation names the shared transaction ID. When new evidence uniquely matches one claimant, exactly that order becomes verified and the allocation ledger shows one allocation.

### F3 Transaction Evidence Graph

- FR-3.1 Every order has a graph linking customer, conversation, order, receipts, claims, statement rows, transaction references, inventory reservations, shipment, and agent decisions/actions.
- FR-3.2 Graph is queryable across the whole business (for example: all orders touching one transaction ID).
- FR-3.3 UI shows a readable node-link view and an "Explain why" panel that states each fact and rule behind a hold or release.
- FR-3.4 Every node and edge records its source (customer, merchant, agent, human) and time.

### F4 Inventory Intelligence

- FR-4.1 Maintains stock per product (and variant if defined). Stock changes are transactional.
- FR-4.2 Reserves stock when an order is created; releases on cancel or expiry of unpaid orders (seller-defined TTL).
- FR-4.3 Prevents overselling, including under concurrent orders.
- FR-4.4 Flags low stock against a threshold.
- FR-4.5 Recommends restock quantities from sales velocity (computed in code), with an LLM-written explanation in plain language.

### F5 Operations and Fulfillment Agent

- FR-5.1 Prepares shipping details and packing/dispatch records.
- FR-5.2 Books couriers through an adapter interface. A clearly labeled simulated courier adapter ships by default.
- FR-5.3 Tracks order progress (APPROVED → DISPATCHED → DELIVERED) with timestamps.
- FR-5.4 Enforces the dispatch guard (INV-3). Requests human approval for sensitive actions.

### F6 Seller Copilot and Business Intelligence

- FR-6.1 Voice-first and text assistant in Urdu, Roman Urdu and English.
- FR-6.2 Answers questions from real records via read-only, tenant-scoped, parameterized tools: weekly profit, pending payments, best sellers, suspicious transactions, what to reorder.
- FR-6.3 All numbers come from code, not from the LLM. The answer cites which records it used.
- FR-6.4 Daily summary (text and voice) of orders, pending payments, held orders, low stock.
- FR-6.5 Dashboard shows the same business metrics visually.

### F7 Seller dashboard, activity feed and audit

- FR-7.1 Dashboard: orders by status, held orders with reasons, approval queue, inventory, statement import, metrics.
- FR-7.2 Live agent activity feed: what each agent is doing now and why (stream of steps and tool calls).
- FR-7.3 Audit log viewer: append-only, filterable, every agent and human action with actor, time, inputs, outputs.
- FR-7.4 Mobile-first responsive layout; usable on a phone.

### F8 Channels and simulation

- FR-8.1 A channel adapter interface for inbound/outbound messages.
- FR-8.2 A multi-customer chat simulator (default) supporting simultaneous conversations, text, images and voice notes. Used for demo and tests.
- FR-8.3 Optional real WhatsApp Cloud API adapter behind a feature flag, default off, sandbox number only.
- FR-8.4 All simulations are labeled in the UI and listed in `docs/SIMULATIONS.md`.

### F9 Accounts, tenancy and settings

- FR-9.1 Firebase Auth sign-in for sellers; roles: owner, staff.
- FR-9.2 Strict per-seller data isolation (INV-5).
- FR-9.3 Settings: price floors and max discount, reservation TTL, match tolerances (time window, amount), approval policies, languages, low-stock thresholds.
- FR-9.4 Product catalog management (name, price, floor price, stock, photos, variants).

### F10 Localization and accessibility

- FR-10.1 UI in English and Urdu with RTL layout support.
- FR-10.2 Voice input and spoken summaries for sellers with low literacy or low vision.
- FR-10.3 WCAG 2.1 AA basics: contrast, keyboard navigation, labels for screen readers, readable touch targets.

## 7. Core flows

**Order lifecycle:** `DRAFT → CONFIRMED → (HELD ⇄ READY_FOR_APPROVAL) → APPROVED → DISPATCHED → DELIVERED`, plus `CANCELLED` and `EXPIRED`.

**Payment status (per order):** `NOT_REQUIRED` (COD), `AWAITING`, `CLAIMED`, `UNVERIFIED`, `CONFLICT`, `VERIFIED`, `REJECTED`.

**Prepaid flow:** customer confirms → stock reserved → payment claim with receipt → extraction → investigation → `VERIFIED` (ready for approval) or `UNVERIFIED`/`CONFLICT` (held, request evidence) → new evidence re-triggers investigation → seller approves → courier booking → dispatch.

**COD flow:** no payment hold, but dispatch still needs seller approval.

## 8. Demo scenario (golden path)

1. Seller has products in stock and imports a statement containing two real transactions (Rs. 5,000 each, different IDs).
2. Three customers place Rs. 5,000 orders at the same time in the simulator. Customers A and B submit the same receipt (same transaction ID). Customer C submits a different receipt.
3. Agents process the three chats, create orders, reserve stock, extract receipts.
4. The Trust Layer detects the duplicate claim, checks the statement, holds A and B, verifies C, and explains the conflict in the evidence graph.
5. The agent drafts clarification messages for A and B. The seller approves them.
6. **Judge curveball:** a judge supplies new evidence (for example a sender name and number from customer A, or a new statement row). The agent re-opens the investigation, re-evaluates, and updates statuses if the conflict can be resolved.
7. Seller approves C (and the resolved order). The verification step confirms no transaction is allocated beyond its amount. The simulated courier books dispatch.

## 9. Success metrics and evaluation

Measured on `eval/` (at least 60 labeled cases: legitimate, duplicate, amount mismatch, altered receipt, missing record, ambiguous):

- Duplicate-claim detection recall and precision
- Reconciliation accuracy
- **Incorrect approval rate (target: 0 on the evaluation set)**
- Order extraction accuracy (items, quantity, price, address) on scripted Urdu/Roman Urdu/English chats
- Mean time to investigate a claim
- Pilot: orders handled, claims flagged, seller-reported time saved

Evaluation data is mostly synthetic. State that openly in the README and the pitch. Pilot data comes from 2–3 real sellers where possible.

## 10. Hackathon compliance checklist

- Agents at the core (yes: investigation, sales, operations, copilot)
- Registered by **Tue 1 Dec 2026**
- Competition requires Google Cloud credits redeemed and used; actual proof or organizer-approved alternative. See CREDITS.md; current eligibility unresolved.
- Public GitHub repository
- Deployed link with working backend and database
- Demo video
- Project name and description
- Submitted by **Fri 4 Dec 2026, 11:59 PM PKT**; live judging Sun 6 Dec

## 11. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Scope is very large for the time | Loop runs in priority tiers (P0 first). A submittable build exists after Milestone 1. |
| Live curveball fails on stage | Deterministic engine, constrained evidence formats, rehearsed scenarios, recorded backup. |
| LLM misreads receipts | Confidence scores, schema validation, human confirmation for low confidence, decisions never depend on LLM judgment. |
| Prompt injection via chats or receipts | INV-4, tool allowlists, adversarial test suite (T-045). |
| Statement missing or late, so honest payments look unverified | Status `UNVERIFIED` (not "fraud"), wording explains the limitation, easy re-import triggers re-investigation. |
| Real integrations block progress | Adapters with labeled simulations. |
| Existing WhatsApp commerce tools in Pakistan | Do not claim novelty of chat automation. Position on cross-order evidence reasoning and explainable holds. Verify any competitor claim before using it. |
