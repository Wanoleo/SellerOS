# User-authorized text sales vertical slice

User requested text sales implementation before UI redesign; mobile excluded.
Added structured Gemini slot extraction, deterministic quote state in Conversation,
strict exact customer confirmation, fenced atomic order/reservation/conversation
commit and authenticated simulation entry. Latest agent reply/order link and a
start-conversation control are functional additions in the existing web layout.
No visual redesign, external channel or courier integration was performed.

DECISION: model cannot supply a financial action or totals. Code calculates prices
and customer confirmation is a separate exact quote-code message. Quote state is
tenant-bound, persisted and versioned; price, stock, floor and customer checks run
again inside the order transaction. Paid calls use the existing durable budgets.
Production chat simulation gets a separate opt-in scoped to one configured demo
seller. Global demo mode and simulated courier sending remain off.

Coverage: quote-only no reservation/order, confirmation creates once, saved quote
after worker restart, no-confirmation/wrong-token/cross-conversation denial, stale
price/stock/expiry, typed clarification, processing order and lease budget, catalog
ID allowlist, forbidden model prices/statuses, redacted data/static prompt,
strict tenant/customer-bound HTTP entry, uncertain frontend retry and registration.
No tests call a paid model. Full gate results recorded below after completion.

Known limits: 20-record catalog, five quote lines, 100 units per line, one order per
conversation, latest reply only, no negotiated discounts. A permanently failed or
waiting-human earlier turn blocks that conversation; cancel obsolete tasks and
start a fresh simulated conversation for recovery. Code supports Roman Urdu input
via structured extraction; live language accuracy is unmeasured. See api/SALES_AGENT.md.
Hosted acceptance, full three-customer demo and independent release audit remain.

Validation passed: 520 backend unit tests; 84 emulator integration tests including
memory/Firestore quote persistence; 57 UI tests plus 9 core web tests; contract,
type/lint/format, production web build, secret scans and deployment syntax checks.
The existing backend-fixture golden driver also passed; it does not exercise AI
or frontend and is not claimed as the complete agent demo. No real provider call,
cloud resource change, commit or push was performed here.
