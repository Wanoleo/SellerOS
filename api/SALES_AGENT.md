# Text sales agent: synthetic chat to confirmed order

This adds a bounded SALES_MESSAGE handler to the existing fenced worker. Gemini
extracts product IDs, quantities and payment mode from English/Urdu/Roman Urdu.
It never returns prices, totals, discounts, actions, tenant/customer IDs, payment
statuses or confirmation authority. Strict response validation rejects extra data.
Only catalog IDs supplied by the server can be selected. Uncertain or ambiguous
requests ask for clarification. Missing quantities/payment mode persist typed
request slots for the next message; raw customer text never enters a system prompt.
Email and long numeric contact/account patterns are redacted before the model.
This is bounded minimization, not a claim of complete PII detection.

Code quotes current catalog prices with integer paisa, checks available stock,
limits five lines and 100 units per line, and shows a deterministic total. No stock
is reserved by quoting. The customer must send `confirm QUOTE_CODE` (or `tasdeeq`
or its Urdu equivalent) as a separate exact message. Quotes expire after ten
minutes. The confirmation path makes no model call. Its transaction rechecks the
job/message/customer/conversation binding, quote, prices, stock, floor and current
role, then atomically reserves stock, records one order, updates conversation state
and writes audits. Concurrent messages cannot mutate another conversation's quote.
Sales jobs cannot call the ordinary order creation path without quote confirmation.

Pending earlier text turns prevent later turns from spending worker lease attempts.
The handler also checks processing order and context versions. Retry after a
committed order cannot reserve stock twice; the persisted conversation records its
order and processed sequence. A new conversation is required for another order.
Prepaid orders remain AWAITING until the existing Trust Layer validates payment;
COD is explicit in the quote and remains cash-on-delivery, never recorded as paid.
Dispatch always needs its separate seller approval.

Simulation is opt-in with CHAT_SIMULATOR_ENABLED=true and, in production, an
explicit CHAT_SIMULATOR_SELLER_ID. This allows synthetic incoming chat for that
seller only. DEMO_ENABLED remains false in production, so courier simulation and
other demo-only outgoing actions stay disabled. No real WhatsApp/Instagram replies
are sent. A caller can start a conversation only for a customer in their tenant.
The existing authenticated message endpoints and API limits apply.

`POST /sellers/{sid}/conversations` accepts only customer_id and an Idempotency-Key.
The response is a labeled ConversationView. GET conversation/list responses now
include sales_reply and sales_order_id; internal sales_state is not exposed.
Conversations stores the latest code-authored simulated reply and quote state,
not a complete assistant transcript. Customer messages remain immutable.

Live extraction shares the existing durable daily budget (30 attempts per seller
per UTC day by default) and three-attempt per-job model cap. A request sends at
most 6000 UTF-8 bytes of customer/catalog/prior typed slots, no customer profile,
and makes one model call. The existing response/token/time bounds apply. The MVP
supports catalogs up to 20 total records, including archived records in the bound.
Catalog overflow or invalid output goes to human review. A failed/waiting-human
earlier text turn blocks that conversation; cancel obsolete tasks to release queue
capacity and start a new simulated conversation. Automatic recovery of a poisoned
thread is not provided. No silent truncation of catalog matching or automatic send.

Deploy API/worker/web with a new image:

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\deploy-live-worker.ps1 -DeployWeb
```

The script enables chat simulation for its selected SellerId on API and worker.
It does not enable courier simulation. No new indexes, secrets or dependencies.
Conversation fields are additive with defaults for old data. Use a sales-capable
image for rollback once new conversation state exists; old decoders may reject it.

Hosted acceptance:
1. Ensure synthetic customers and products exist. Open Conversations, expand
   Start a simulated customer conversation, choose a customer, and start it.
2. Send `Mujhe 1 Chocolate Box chahiye, prepaid` using an actual catalog name.
3. Wait for the worker, then Refresh. Check the quoted item, quantity, price,
   total, mode and expiry. Send the displayed `confirm <code>` exactly.
4. Wait and Refresh. Open recorded order and check one reservation/order and
   AWAITING payment. Continue with receipt and merchant record verification.
5. Repeat a partial request (product only, then quantity/payment mode), a wrong
   quote code, changed stock/price and an unknown product. None may bypass guards.

Tests use fake model responses. Real sales extraction and hosted UX remain pending
the operator smoke test; earlier live receipt success is not sales-model evidence.
