# Backend continuation - 4 December 2026

Resumed the user-assigned full-feature implementation in the existing worktree.
Preserved all prior source, client ownership and uncommitted changes. No commits,
pushes, deployment, credential changes or task-status changes.

## Change

`api/llm/sales.py` now accepts customer risk notes only as a list before filtering
the two allowlisted factual codes. Previously null/integer values raised TypeError
and string/dictionary values could be accepted as containers. The original mypy
failure identified this boundary. Added failing tests before the repair.

`api/tests/test_sales_gateway.py` covers null, integer, string and dictionary
inputs, allowed codes and unrelated/instruction-bearing values. Added a service
regression in `api/tests/test_sales_context.py` for customer/tenant isolation,
bounded/incomplete history and read-only risk-note behavior. Tests use synthetic
read-model conflicts; they do not introduce a service bypass for payment status.

## Observed checks

| Command/check | Result |
|---|---|
| `python scripts/project.py lint` using `.venv/Scripts/python.exe` | Passed: ruff check/format; mypy 189 source files |
| Focused thirteen-file backend suite below | Passed: 59 tests |
| `npm.cmd run verify` in `web` | Passed: schema check, types, lint, 67 UI tests, 9 core tests, production build |
| `npm.cmd run verify` in `mobile` | Passed: types, lint, 35 tests |
| `python scripts/project.py e2e-golden` | Passed twice inside the command; synthetic backend fixture driver only |
| `python scripts/project.py eval` | 60/60 synthetic rules/ledger cases; zero incorrect verifications; excludes AI accuracy |
| `python scripts/project.py security` | Passed: offline checks zero findings; directory and git-history gitleaks scans no leaks |
| `python scripts/project.py verify` | NOT PASSED: initial mypy failure repaired; subsequent full unit run stalled on local asyncio socket creation |
| Full unit diagnostic with `-o faulthandler_timeout=45` | Stalled in `socket._fallback_socketpair -> accept`, while constructing Windows asyncio loop for `test_admission.py`; interrupted after diagnostic stack |
| Firebase emulator integration through sanitized project runner | BLOCKED before tests: hub port 4400 on 127.0.0.1 did not become active within 60000ms |

Focused test files under `api/tests/`: `test_sales_gateway.py`,
`test_sales_context.py`, `test_advisory_gateway.py`, `test_business_advisory.py`,
`test_advisory_retention.py`, `test_copilot_voice.py`,
`test_receipt_observations.py`, `test_sales_contacts.py`,
`test_workflow_adapters.py`, `test_approval_policy.py`, `test_copilot_ranges.py`,
`test_conversation_takeover.py`, `test_sales_repeat_order.py`.

No network policy, test, scanner or application guard was weakened to obtain a
pass. A focused pass does not substitute for the blocked full suite. Existing
84-emulator/554-unit results predate the latest additions.

## Resume

1. In an environment with working localhost sockets, run
   `.\.venv\Scripts\python.exe scripts/project.py verify` and then
   `.\.venv\Scripts\python.exe scripts/project.py test`. Preserve failures for
   repair; do not skip admission, HTTP or Firestore tests.
2. Obtain `ANTIGRAVITY_RESULTS.md` before closing client ownership or claiming
   complete Urdu/accessibility/usability acceptance. That file is absent here.
3. Remaining gates include current browser/device audio/photo acceptance,
   measured receipt/voice/chat extraction and tamper evaluation, fresh native APK,
   combined release review and authorized human release steps.
4. Live WhatsApp/Instagram/courier accounts remain unconnected. No real API
   credentials/contracts were supplied; simulations stay explicitly labeled.

DECISION: configurable approval roles never permit automated human approval or
amount-mismatch verification. Existing `owner_only`/`owner_or_staff` policy tests
pass; exact ledger conservation and separate human dispatch approval remain.
