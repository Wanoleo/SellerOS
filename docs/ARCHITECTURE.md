# SellerOS — Architecture

## 1. System overview

```
Customer chat (simulator / WhatsApp adapter)
        │ messages, images, voice notes   (UNTRUSTED)
        ▼
 Channel Adapter ──► Ingestion (validate, store, hash, scan)
                           │
          ┌────────────────┼──────────────────┐
          ▼                ▼                  ▼
    Sales Agent     Investigator Agent   Ops Agent        Seller Copilot
   (LLM + tools)    (LLM + tools)        (LLM + tools)    (LLM + read-only tools)
          │                │                  │                  │
          └──────► Domain services (deterministic, tenant-scoped) ◄──┘
                   orders · inventory · trust engine · allocation ledger ·
                   evidence graph · approvals · audit
                           │
                  Firestore · Cloud Storage · Secret Manager
                           │
                  React dashboard (activity feed, graph, approvals)
```

Rule: **agents call tools; tools call domain services; only domain services write data.**
Agents never write to the database directly and never change statuses by themselves.

## 2. Agents

We use few, reliable agents. Each is a Gemini function-calling loop with a fixed tool allowlist.

| Agent | Purpose | LLM does | Code does |
|---|---|---|---|
| Sales | Customer conversation to confirmed order | understand, reply, negotiate wording | price floor, stock check, order creation, reservation |
| Investigator | Payment claim investigation | extract receipt fields, explain findings, draft messages | all matching, duplicate detection, allocation, status change |
| Ops | Fulfillment | summarize, prepare packing text | dispatch guard, courier adapter, tracking |
| Copilot | Seller Q&A and daily summary | understand question, phrase answer | all queries and numbers (read-only tools) |

Agent loop (all agents): `observe → reason → plan → act (tool) → verify → adapt`, with
max step count, per-run timeout, and every step written to `agent_runs` and `audit_log`.

**Tool rules**
- Tools are typed functions with pydantic input/output. Inputs from the LLM are validated; invalid calls are rejected and logged.
- Tools receive `seller_id` from the authenticated session, never from LLM arguments.
- Tools that change state are idempotent (idempotency key) and return the new state.
- The Copilot has read-only tools only.
- Customer-supplied text is passed as quoted data inside a fixed template, never concatenated into the system prompt (INV-4).

### LLM gateway (`api/llm/`)
Single wrapper for Gemini: structured-output schemas, retries with backoff, timeouts, token/cost logging
without PII, safety settings, and a `FakeLLM` (scripted responses) and `RecordedLLM` (fixtures) for tests.
No other module imports the Gemini SDK.

## 3. Data model (Firestore)

Everything lives under `sellers/{seller_id}`; `members/{uid}` holds role `owner|staff`.

```
sellers/{sid}
  settings                       price rules, TTL, tolerances, thresholds, language
  members/{uid}                  role
  products/{pid}                 name, price, floor_price, stock, reserved, low_stock_threshold, photos[]
  customers/{cid}                name, phone_hash, language, notes, order_count
  conversations/{convid}         customer_id, channel, status
    messages/{mid}               role(customer|agent|seller), type(text|image|voice), content_ref, ts
  orders/{oid}                   items[], total, payment_mode, status, payment_status, customer_id, address, version
  payment_claims/{claimid}       order_id, evidence_id, txn_id_norm, amount, ts, sender{name,last4,phone_hash}, status
  evidence/{eid}                 file_ref, sha256, phash, extracted{field,value,confidence}[], tamper_signals[]
  statement_rows/{rid}           txn_id_norm, amount, ts, counterparty{name,last4,phone_hash}, channel, source_import_id
  statement_imports/{iid}        source(csv|sms), status(pending_confirm|confirmed), row_count
  allocations/{aid}              statement_row_id, order_id, amount, created_by(engine|human), reason
  evidence_nodes/{nid}           type, ref_id, source(customer|merchant|agent|human), ts
  evidence_edges/{eid}           from, to, type, ts
  shipments/{shid}               order_id, courier, tracking, status, simulated(bool)
  approvals/{apid}               order_id, kind(dispatch|override|message), approver_uid, ts, reason
  agent_runs/{rid}               agent, trigger, steps[], outcome
  audit_log/{lid}                actor(agent|human|system), action, target, before/after hashes, ts   (append-only)
```

Rules: no raw full bank account numbers or card numbers stored (last 4 only). Phone numbers stored hashed
for matching plus an encrypted display value. Evidence files in Cloud Storage, private, accessed by short-lived signed URLs.

## 4. State machines

**Order status:** `DRAFT → CONFIRMED → HELD | READY_FOR_APPROVAL → APPROVED → DISPATCHED → DELIVERED`;
`CANCELLED` and `EXPIRED` from `DRAFT/CONFIRMED/HELD`. Transitions live in one module with a transition table and tests; illegal transitions raise.

**Payment status:** `NOT_REQUIRED | AWAITING → CLAIMED → (VERIFIED | UNVERIFIED | CONFLICT | REJECTED)`.
`UNVERIFIED`/`CONFLICT` can return to `CLAIMED` on new evidence and be re-investigated.

**Dispatch guard (INV-3):** `can_dispatch(order) = status == APPROVED AND ((payment_mode == PREPAID AND payment_status == VERIFIED) OR (payment_mode == COD AND payment_status == NOT_REQUIRED)) AND approval(kind=dispatch) exists AND allocation invariant holds`.

## 5. Trust engine (deterministic reconciliation)

Inputs: a payment claim (extracted receipt fields + confidence), statement rows, all other claims, seller settings.
Output: a `Finding` list and a proposed payment status. The LLM is not involved in this module.

**Normalization:** transaction IDs uppercased, whitespace/dashes removed; amounts in integer paisa; timestamps converted to Asia/Karachi;
phones normalized to E.164 then hashed; names casefolded with transliteration-tolerant comparison (advisory).

**Rules** (order matters; `MATCHED` requires R1 and none of R2, R4, R5, R7):

| ID | Rule | Result |
|---|---|---|
| R1 | Claim txn ID equals a statement row, amount equal, row has remaining unallocated amount ≥ claim, time within window | candidate `MATCHED` |
| R2 | Txn ID found but amount differs | `CONFLICT` (amount mismatch) |
| R3 | No statement row for txn ID | `UNVERIFIED` (record may be late; request evidence or re-import) |
| R4 | Same normalized txn ID claimed by more than one open order | all involved `CONFLICT` (duplicate claim) |
| R5 | Statement row already fully allocated to another order | `CONFLICT` (already used) |
| R6 | Receipt time implausible vs order time or vs statement time | flag only; adds finding, never verifies |
| R7 | Statement counterparty (name/last4/phone) contradicts claimant-provided sender | `CONFLICT` (sender mismatch) |
| R8 | Same file SHA-256 or very close perceptual hash used by another order | flag, escalates to duplicate handling like R4 |
| R9 | Resolution: after new evidence, re-run all open claims referencing the same statement row. If exactly one claim satisfies R1 with sender evidence and no conflicts, allocate to it; others stay held with an explanation | allocation + `VERIFIED` for one |

**Advisory signals** (metadata anomalies, Gemini visual inconsistency, low extraction confidence) can only add findings
and move a claim toward held; they can never produce `VERIFIED`.

**Allocation ledger:** allocations are created in a Firestore transaction together with the status change. Invariants checked after every
write and in property tests: sum of allocations per statement row ≤ row amount; a txn is allocated to one order unless the seller explicitly splits;
each `VERIFIED` order has allocations summing to at least its total.

**Idempotency:** investigating the same claim with unchanged evidence yields the same findings and writes nothing new.

**Manual override:** owner only, mandatory reason, creates an `approvals` record of kind `override`, writes audit, and requests deterministic re-investigation. Never bypass matching or allocation; the order stays held if evidence is insufficient.

## 6. Evidence graph

Nodes: `customer, conversation, message, order, receipt, claim, statement_row, txn_ref, reservation, shipment, decision, action`.
Edges: `placed, contains, claims_payment, matches, conflicts_with, duplicates, allocates, reserves, ships, decided_by, caused_by`.
Built by domain services as side effects of events (not by the LLM). API returns a subgraph for an order or for a transaction ID.
The "Explain why" text is generated from the findings (templated facts first, optional LLM phrasing; facts must match the findings).

## 7. API surface (FastAPI, all routes require auth except `/health`)

```
GET  /health
POST /sellers/{sid}/products            GET /sellers/{sid}/products
POST /sellers/{sid}/conversations/{id}/messages     (ingest; simulator uses the same path)
GET  /sellers/{sid}/orders              GET /sellers/{sid}/orders/{oid}
POST /sellers/{sid}/orders/{oid}/approve-dispatch   POST .../override-payment
POST /sellers/{sid}/statements/import   POST .../statements/{iid}/confirm
POST /sellers/{sid}/claims/{cid}/reinvestigate
GET  /sellers/{sid}/graph?order_id=|txn_id=
GET  /sellers/{sid}/feed (SSE)          GET /sellers/{sid}/audit
POST /sellers/{sid}/copilot/ask         GET /sellers/{sid}/summary/daily
GET  /sellers/{sid}/inventory/recommendations
POST /sellers/{sid}/simulator/scenarios/{name}      (demo fixtures, disabled in prod unless flag)
```

## 8. Adapters

- `ChannelAdapter`: `SimulatorAdapter` (default), `WhatsAppCloudAdapter` (flag, sandbox only).
- `CourierAdapter`: `SimulatedCourier` (default, labeled), others later.
- `Clock` and `IdGenerator` are injected so tests and demos are deterministic.

## 9. Frontend structure

Pages: Login, Dashboard, Orders (list/detail with graph + explain), Approvals, Inventory, Statements, Conversations (simulator),
Copilot (voice/text), Activity feed, Audit log, Settings. Language switch EN/UR with RTL. Mobile-first.
State via a typed API client generated from the OpenAPI schema; no business logic in the UI beyond presentation.

## 10. Deployment (Google Cloud)

- Cloud Run service `selleros-api` (min instances 0–1), Firebase Hosting for `web/`.
- Secret Manager for Gemini key and any adapter tokens; runtime service account with least privilege.
- Firestore + Storage in one region; Firestore security rules as defense in depth behind API checks.
- Environments: `local` (emulators), `prod`. `.env.example` lists all variables, no real values.

## 11. Observability

Structured JSON logs without PII, request IDs, per-agent-run traces (steps, tool calls, latency), error reporting,
and a `/feed` stream for live demo visibility.
