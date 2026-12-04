# Complete PRD recheck and approval-policy repair - 4 December 2026

User requested checking every feature against the PRD again. Read the required
project/handoff order, full PRD and relevant MVP/release/runtime contracts; inspected
actual backend services, schema, worker/gateway behavior, web/native callers,
settings, translation, activity, graph, tests, evaluation files and demo/docs.
No Antigravity handback exists. No protected specifications/client source edited.
Preserved all uncommitted work; no reset, commit, push, deployment or credentials.

## Deliverable

`evidence/audit/PRD_RECHECK_2026-12-04.md` maps every unique FR requirement and
separately reviews PRD goals/core flows/acceptance/evaluation/compliance. A local
regex comparison against `docs/PRD.md` asserted 50 rows, no duplicate IDs, no
missing/extra IDs, and counted **37 source-present / 12 partial / 1 optional absent**.
None is marked release-verified. The earlier feature-readiness table is retained
as history and now points to the strict audit as authoritative.

Confirmed actual source gaps include AI advisory clients, customer receipt-text
extraction, metadata anomaly analysis, customer-language/specific clarification,
conditional complete graph context, full runtime tool-call/audit experience,
settings controls, complete localization/a11y and optional WhatsApp implementation.
Also absent/unproven: full demo/variant kit, current README, requested evaluation
metrics/report, actual AI/voice/tamper accuracy, pilot/release/compliance evidence.
These findings are not automatically resolved by this audit.

## Safety fix discovered by the audit

`SettingsRequest` supplies default approval roles. Existing web/native save code
omits those fields. The route constructed a full BusinessSettings replacement,
silently converting existing `owner_only` policies back to `owner_or_staff`.
Omitted/default-explicit roles also shared a request digest despite distinct intent.

Tests first: two regressions in `api/tests/test_approval_policy.py` failed on the
old behavior. `api/backend_http.py:update_business_settings` now sends the explicit
field set. `api/services/operations.py:update_settings` validates supplied names,
merges only supplied fields into the transaction's current record, increments the
version and fingerprints explicit presence for idempotency. Existing full-record
service calls keep replacement behavior. Owner/tenant/version checks and audit
remain intact. Public OpenAPI/TypeScript schema unchanged.

DECISION: preserve omitted policy fields for request clients. An owner can
explicitly change a role with a new request; omission cannot lower policy.
Do not implement amount tolerance as a merchant-allocation bypass. Do not fill
graph/audit gaps with fabricated conversations/tool events or private raw logs.

## Observed verification

```powershell
.\.venv\Scripts\python.exe -m pytest api/tests/test_approval_policy.py api/tests/test_backend_completion.py api/tests/test_operations_completion.py api/tests/test_workflow_adapters.py api/tests/test_contract_static.py -q
.\.venv\Scripts\python.exe scripts/project.py lint
.\.venv\Scripts\python.exe scripts/project.py security
```

- Focused route-function/service/contract suite: **33 passed**, exit 0.
- Lint/types: **passed**, exit 0; ruff/check/format, mypy 198 source files.
- Security: **passed**, exit 0; offline checks zero findings, directory and
  git-history gitleaks scans completed with no leaks found.
- Broader named suite identical to `backend-away-continuation.md` with the two
  new approval regressions included: **351 passed**, exit 0. Includes core domain,
  payments, jobs, sales, operations, settings/approvals, catalog/stock, graphs,
  privacy, extraction scorer, contract equality and mocked Firestore cases.
- Requirement coverage assertion: **passed**, exactly all 50 unique PRD IDs.

No new full verify/emulator/browser/device/model pass claimed. HTTP/socket and
emulator blockers, web type failure and native interaction failures remain as
recorded in the prior continuation evidence. Calling the route function directly
does not exercise HTTP middleware/auth transport or Firebase transactions.

Current task/ownership/gaps and account-switch notes updated; checkpoint refreshed
after saving. No backlog completion checkbox or release approval changed.
