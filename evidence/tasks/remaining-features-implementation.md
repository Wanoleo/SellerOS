# Remaining feature implementation - 4 December 2026

Continues the user's full-feature assignment and explicit client takeover. Read
required handoff/spec contracts and actual source/status before editing. No
subagents, credentials, real model calls, cloud writes, commit, push, reset,
process restart or deployment. Existing uncommitted source preserved.

## Implemented in this continuation

### Bounded Copilot function calling

New api/llm/copilot_tools.py provides a real Vertex function-call conversation:
fixed read_business_report followed by finish_report. Only the report enum is
model-selected. Tenant, dates, language, tools and read implementation are bound
server-side. The final answer, numbers and citations are returned from code;
finish accepts no answer/money/status arguments. Model receives only minimal
availability/report metadata after the read, not private report contents.

VertexTransport.function_turn uses the existing fixed provider destination and
session, redirects disabled, transient errors handled, bounded response streaming,
forced allowlisted function name and maxOutputTokens256. Model content/signature
is preserved for the follow-up. Strict schemas reject text answers, unknown or
parallel tools, extra tenant arguments and repeats. New subclass is wired into
production composition only when AI is enabled; no deployment or live call ran.
Existing fake readers and structured merchant/restock/receipt paths remain valid.

Exactly two turns maximum, existing durable per-job3-call/per-seller quotas and
fences, conservative cumulative8000-byte budget, cooperative25-second deadline
checked around each call. In-flight transport still has its own bounded timeout;
this is not proof of a strict25-second interrupt or measured token/model quality.
Membership/cancellation are rechecked before reading and publication. Fixed
proposal/completion/finish/denial events are append-only, with no raw model text.
A new regression reproduced budget denial lacking an explicit tool-denied event;
provider/budget failures now audit rejection before propagating the safe outcome.

This implements Copilot's bounded read-only tool path. Sales/Investigator/Ops
still use deterministic handlers and structured model extraction; no claim that
the whole broader general-agent roadmap or ADK runtime is complete.

Primary paths: api/llm/{copilot_tools,gateway}.py, api/services/advisory.py,
api/production.py. Wire format checked against official Google REST documentation:
https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/models/function-calling
No external package/provider credentials were added.

### Manual-order conversation provenance

POST /sellers/{sid}/orders/{oid}/link-conversation allows a human to attach a real
existing conversation for the same customer and tenant. Strict confirmation,
current order version, authenticated membership, idempotency and service-layer
human checks apply. It records a human-sourced graph relationship and audit event;
it creates no chat and changes no financial/order/stock/approval state or version.
An order with no actual chat remains honestly unlinked. Web/native order-detail
controls show only same-customer records, require explicit confirmation and reload
the graph. Conversation list is bounded to50; older records may require further
navigation/API use. No fake graph nodes were created to inflate completeness.

Primary paths: api/services/{commerce,graph_events}.py, api/http.py,
web/src/components/order-conversation-link.tsx, web/src/pages/order-detail.tsx,
mobile/src/components/OrderConversationLink.tsx, mobile/app/order/[id].tsx,
mobile/src/api/client.ts. OpenAPI and generated TS refreshed:69 paths,79 schemas.

### Redacted audit inspection and full-history filters

AuditEvent/AuditView now add optional input_hash. _mutate derives a scoped
fingerprint from seller, actor, operation and request digest; ContextVar restoration
prevents leaking a previous request context. It persists through the strict codec,
while old events default to null. No raw input, addresses, messages or model text
are added to audit storage or SSE. Existing output action/before/after fingerprints
remain authoritative. Web/native inspectors expose these fingerprints, recorded
action and explicit privacy notices; older missing fingerprints are labeled.
Both clients now expose server-wide actor/target filters as well as action,
separately from loaded-page free-text search. Exact tenant repository filters
already precede limit/cursor. Full structured redacted input/output inspection
remains narrower than the literal PRD; do not log PII to close that gap.

### Urdu and accessibility follow-up

Localized remaining web business-policy/TTL/audit labels and messages. Added shared
native owner/audit copy and translations, numeric-input accessible labels and the
named expiry switch. Existing English/Urdu RTL behavior retained. Added UI tests
for Urdu settings/control names and human-only conversation linking. This is
label/interaction coverage, not a complete WCAG AA or full localization certificate.

A new settings preview test exposed a production render loop: ReservationPolicy
passed a freshly allocated fixture to useResource every render. Moved it to a
stable module constant. New web audit test also initially used an unstable mock
session; that test mock was corrected without weakening production dependencies.
Intermediate failed/interrupted runs are not passes.

## Verification collected so far

- Named broad backend suite:385 passed,1 Starlette deprecation warning,EXIT0.
  .local/remaining-backend-focused.log. Same named paths as fast-feature evidence
  plus test_audit_input_fingerprints.py,test_copilot_tool_loop.py,
  test_function_transport.py,test_order_conversation_link.py. This precedes the
  final budget-audit regression; later focused results will be appended.
- Later focused route/domain/graph/runtime/contract checks:46 passed,EXIT0 after
  strict confirmation and human graph provenance changes; final budget follow-up
  check is pending collection. No full HTTP transport implied.
- Backend lint/types: passed208 source files,226 formatted files before the final
  small budget-denial follow-up. Final lint rerun pending collection.
- Native final verify:47 tests/13 suites,TypeScript and ESLint passed,EXIT0.
  .local/remaining-native-verify.log.
- Web focused settings/audit/link tests:7 passed/3 files,EXIT0 after fixture repair.
  .local/remaining-web-focused.log. Final full web gate pending collection.
- Memory integration:5 passed,5 deselected,EXIT0. Firestore not included.
- Synthetic golden backend driver:twice passed,EXIT0; no UI/AI/provider integration.
- Synthetic rules/ledger eval:60/60,incorrect verifications0,duplicateTP20/FP0/FN0/
  TN40,precision/recall1.0,accuracy1.0. AI extraction remains unmeasured0/32.
- Security:offline0findings and directory/history gitleaks no leaks,EXIT0;
  .local/remaining-security.log. This preceded final small runtime/test follow-up.

Fresh canonical project.py verify passed lint/types then stalled without a final
unit result; interrupted EXIT1. No full backend pass. Earlier socketpair/accept
and emulator-start diagnostics remain relevant background, not a new diagnosis
from this run. No emulator or browser rerun was used to bypass existing blockers.

Axe package discovery command npm view @axe-core/playwright version with10-second
fetch timeout/no retries failed ENOTFOUND registry.npmjs.org. No package was
installed or dependency lock changed. Existing browser execution is unverified;
no AA/axe pass claimed. Do not work around network policy or mark absent results
as passes. Current APK/model/device/pilot/privacy/full release gates remain open.

## Decisions and remaining work

DECISION: only genuine conversation records can be linked. No automatic status or
approval changes. Exact merchant allocation and separate human dispatch approval
remain mandatory. Amount-tolerance exception remains unresolved/conservative;
no financial safety bypass. Audit inspection uses metadata/fingerprints, not raw
private payloads. Provider adapters need reviewed outbox/authorization and cannot
be represented as working merely by widening the simulator channel enum.

Remaining: general tool-calling flows beyond Copilot, richer safe audit inspection,
full Urdu/AA, optional WhatsApp sandbox adapter/integration, complete connected
V1-V5/reset/recording kit, full HTTP/Firestore/load and real synthetic model/device/
new APK acceptance. Independent release/privacy/migration/restore/pilot/submission
work is not supplied by local source presence. Handoff will be refreshed after
collecting all current results. No roadmap checkbox or human approval changed.

## Final collected results

- Final focused backend follow-up:74 passed,EXIT0. Includes the newly failing-before
  budget-denial audit regression and strict route confirmation negatives. Formatting
  gate initially rejected the Python3.14 exception syntax formatting; formatter
  applied and final lint passed208 source files/226 formatted files,EXIT0.
- Final post-format runtime/transport/audit subset:19 passed,EXIT0.
- Web full verify:81 UI tests/19 files and9core passed; schema equality,TypeScript,
  ESLint and Vite build passed,EXIT0. .local/remaining-web-verify.log. Warning:
  ~590KB bundle. The earlier unstable-mock/preview-loop runs were interrupted;
  intermediate fixture typing/query-API mistakes were fixed, not skipped.
- Native final verify:47 tests/13 suites,TypeScript and ESLint passed,EXIT0.
- Final security after runtime changes:offline0findings plus directory and complete
  git-history gitleaks scans no leaks,EXIT0. .local/remaining-security-final.log.
- Memory5 passed/5 deselected and golden twice/eval60 remain scoped as above.
- Full baseline still NOT passed: fresh verify stalled after lint/types and was
  interrupted EXIT1; no completed unit count. Emulator/browser/model/device gates
  remain unpassed. No package install/network-policy changes or gate weakening.

SPEC-QUESTION: FR-9.3 asks for amount tolerance while the existing reconciliation/
allocation safety contract requires exact covered payment. This continuation does
not implement a tolerance bypass. A reviewed clarification is required for that
setting; exact matching/allocation remains enforced meanwhile.

All50 unique FR IDs were checked against the updated matrix:44 source-present,
5 partial,1 optional absent. FR-3.1 now has a real manual-order link capability;
orders with no chat remain honestly unlinked. Copilot loop and fingerprints improve
FR-7.2/7.3 without claiming their whole broader scope complete. Semantic handoff,
feature tracker, client contract note and append-only progress updated; local
account checkpoint refreshed. No source tests are awaiting output collection.
