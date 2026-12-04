# Payment backend integration contract — draft for team review

`PaymentService` extends `CommerceService` and owns claim/status/ledger writes.
It does not call Gemini. It has no default reconciler and never accepts a requested
verification status from a customer, agent tool or HTTP request.

## AI teammate boundary

Implement `DeterministicReconciler.evaluate(ReconciliationContext)` as pure Python
rules R1-R9. Inject it into PaymentService together with the repository and the
same stable server-only reference key used for CSV imports. Do not implement this
interface with an LLM or make network calls from it: Firestore can retry the whole
callback. The interface is trusted application configuration, never selected by
customer text. Fake/scripted reconcilers in tests are not production implementations.

The context contains immutable order/claim/merchant-row data, active related claims
and existing allocations. Return `ReconciliationDecision(status, rule_codes)`.
VERIFIED requires R1; R9 resolution requires explicit R9 plus independently checked
unique sender corroboration. Raw transaction IDs are not persisted; use the shared
normalization/HMAC helper through the backend. No model gets the HMAC key or chooses
the seller/role from tool arguments.

## Ingestion and investigation

1. An ingestion adapter validates the message/evidence reference, obtains typed
   receipt fields and the backend-computed evidence SHA-256, and creates ClaimInput.
   Treat extraction as untrusted data, including advisory flags that can only hold.
2. Call `record_claim(actor, key, order_id, expected_order_version, input)`. The
   actor comes from trusted session code. This records a held claim, increments the
   order evidence version, invalidates approval and holds current duplicate orders.
3. Call `reconcile_claim(actor, key, claim_id, expected_claim_version)`. The backend
   loads authoritative rows and confirmed import metadata, runs the deterministic
   reconciler and independently checks reference/amount/time/sender/duplicate and
   allocation constraints. It creates an allocation, updates claim/order and audit
   together. Missing reconciler returns 503. No raw mark-paid API exists.
4. Human dispatch approval remains separate. Simulated dispatch still requires the
   approval/payment/ledger guard and is explicitly labeled.

Both calls have idempotency. New claims invalidate stale approvals in their commit;
shared seller-scoped reference/evidence lock docs serialize competing claim and
allocation operations. Claims are immutable apart from status/version. New evidence
requires a new claim. Replaying the same key has no further effects; a new key may
write replay/lock bookkeeping but never duplicates allocations or financial audits.

## Conservative policies and incomplete integration

- One exact full-payment row per order/transaction in this slice; no partial/split
  allocations. Ledger IDs equal statement-row IDs, guarded by create preconditions.
- Fresh duplicate resolution can verify exactly one sender-last4 match when the
  deterministic reconciler explicitly emits R9. All competing claims remain held.
  Rechecking a loser with consistent R9 findings preserves the verified winner.
- A row already allocated to another order is never silently reassigned. Both
  orders remain held until a reviewed reversal/reallocation policy exists.
- Sender names/phones, perceptual-hash similarity, order-relative time plausibility
  and extraction confidence require the complete reconciler/evidence pipeline.
  The backend hard bound currently compares receipt/statement times (at most 24h).
  This is a conservative configurable bound for review, not a validated fraud rule.
- Already shipped orders are not reversed. New conflicting related claims append
  payment.incident audit events; a complete incident workflow is still required.
- No claim HTTP ingestion or reinvestigation endpoint is exposed yet. Message/file
  provenance validation, async job/outbox delivery, stored findings/evidence graph,
  real reconciler and agent/tool wiring must be reviewed before public use.

Keep repository writes inside the services. Never let an agent write claims or
allocations directly. The integration/emulator fixtures use synthetic data only.
