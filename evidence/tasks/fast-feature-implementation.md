# Fast full-feature follow-up - 4 December 2026

User authorized continuing full-feature work while away, strict PRD recheck, and
explicit client takeover: "Take over client work now". This supersedes the old
Antigravity exclusive split; existing client work was preserved. No subagents,
commit, push, reset, deployment, credential access or cloud writes.

## Resulting behavior

- Customer receipt text now has a distinct queued extraction endpoint:
  POST /sellers/{sid}/claims/extract-text, advisory task receipt_text. Uses a static
  untrusted-data prompt/schema, validates/grounds amount/reference/time/sender,
  minimizes and encrypts private requester-scoped previews. Explicit preview flags
  include merchant_record=false. It never creates merchant records, claims or
  allocations. Existing worker fencing, admission and retention apply.
- Clarification drafts request the specific missing evidence from failed rules,
  using the order customer's language when available. EN/Urdu/Roman Urdu copy;
  human-approved simulated send remains a separate operation.
- New evidence stores advisory editing-software metadata hints before stripping
  EXIF. Both extracted and manually entered stored-evidence claims inherit the
  hold. It cannot verify payment. Known software heuristics are not a general
  forgery detector or retrospective migration. PNG verify-order regression fixed.
- Both clients now wire merchant text, copilot, restock and receipt text to queued
  advisory APIs. Accepted IDs survive pending-result retries; retries GET the
  result rather than submitting again. Components reset for seller/input scope
  and ignore late unmounted results. Merchant output fills editable review fields;
  attestation/import remains separate. Copilot has explicit three-language reply
  controls. Restock quantities remain code-computed, displayed with product names.
- Owner approval-role controls added to both clients. Web reservation expiry
  enable/TTL control added. Server continues preserving omitted fields atomically,
  requiring owner/version/fresh-request checks. No automatic dispatch mode.
- Audit exact action/actor/target filters run before pagination in memory and
  tenant Firestore repositories. Both clients expose a business-wide action filter
  separately from local loaded-page search. Composite index definitions updated
  but not deployed or emulator-validated. Raw input/output audit inspection is
  still incomplete; no private raw logs added.
- Web WAV selection supports FileReader when File.arrayBuffer is unavailable;
  read failures are caught and unmounted updates guarded. Native lifecycle test
  mocks are stable, await cleanup and restore spies after unmount. No production
  listener cleanup was weakened. Wrong whatsapp fixture corrected to simulator.
- Evaluation now records observed duplicate-rule confusion counts/precision/recall,
  reconciliation accuracy and time, plus evidence/EVAL_RESULTS.md. None measures
  actual Gemini accuracy. Root README now describes the prototype, setup and
  simulations; original saved as docs/SPEC_PACK_README.md. DEMO_SCRIPT supplies
  talk track/curveballs/fallback; complete connected seed/reset/variants absent.

Primary source paths: api/{advisory_http,ai_contracts,evaluation,schemas}.py;
api/{domain/advisory,domain/evidence,llm/advisory}.py;
api/services/{advisory,findings,image_validation,evidence,payments,commerce}.py;
api/repo/{base,memory,firestore}.py; api/http.py; api/firestore.indexes.json;
api/openapi.json; web/src/lib/contracts.ts; web/src/components/ai-advisory.tsx;
mobile/src/components/AIAdvisory.tsx; client merchant/claim/copilot/inventory/
settings/activity screens; mobile/src/api/{client,types}.ts. UI translations and
handoff reason labels expanded, but not all hard-coded strings are translated.

## Tests and failures observed

New backend cases: test_targeted_drafts.py, test_receipt_text_preview.py,
test_metadata_signals.py, test_evaluation_metrics.py, test_audit_filters.py.
Initial missing-function/route failures and metadata failures preceded repairs.
An intermediate EXIF-before-verify change broke PNG verification; corrected by
verifying first and inspecting software only on the second image open. Expanded
receipt negatives reject invented fields and instruction/status output. Audit
filter tests put the matching event beyond60 nonmatches to prove filtering before
limit and tenant separation; mocked Firestore query uses fixed fields.

Web/native advisory tests prove pending GET retries never re-POST/import and late
unmounted result handling. Initial web focused run with unhandled missing-job mock
was not considered passed; explicit fake job fixture added. No paid model calls.

Latest exact checks and retained local output:
- web/npm.cmd run verify: EXIT0. Schema equality, tsc, ESLint,78 UI tests/17 files,
  9 core tests, Vite build. .local/final-web-verify.log. Chunk warning ~584KB.
- mobile/npm.cmd run verify: EXIT0. tsc,ESLint,43 tests/11 suites.
  .local/final-native-verify.log. A subsequent settings regression is in progress.
- .venv/Scripts/python.exe scripts/project.py lint: EXIT0; ruff/check/format,
  221 files formatted, mypy203 source files. .local/final-backend-lint.log.
- Named backend regression: EXIT0,365 passed,1 Starlette deprecation warning,
  .local/final-backend-focused.log. This named suite excludes blocked HTTP tests;
  it is not the complete canonical unit gate. Invocation uses the named paths in
  backend-away-continuation.md plus test_targeted_drafts.py,
  test_receipt_text_preview.py,test_metadata_signals.py,test_evaluation_metrics.py,
  test_audit_filters.py. Earlier390-case output used a different list; do not add
  overlapping counts or infer results from the lost intermediate command output.
- .venv/Scripts/python.exe scripts/project.py security: EXIT0, offline0findings,
  directory and git-history gitleaks scans no leaks; .local/final-security.log.
- Full verify freshly passed lint/types then stalled after22 dots in Windows
  asyncio socketpair/accept; interrupted EXIT1. No full baseline pass.
- Emulator hub cannot activate localhost4400; no current Firestore integration pass.
- Standard browser command hit occupied5173. Separate ignored Playwright config
  on5187 also produced no test results and was interrupted EXIT1. No browser pass;
  no original server restarted or killed. Do not treat preview specs as connected
  backend/model acceptance even when those specs eventually run.

Final memory integration/eval/golden and native settings results are appended below. Missing output is never a pass.

## Remaining scope and release boundary

Current strict PRD matrix has exactly50 unique rows:43 source-present,6 partial,
1 optional absent. No row means release-certified. Remaining partials:
FR-3.1 manual-order conversation graph, FR-7.2 general function-calling loop,
FR-7.3 redacted input/output audit inspection, FR-9.3 amount tolerance conservative
exception, FR-10.1 complete Urdu, FR-10.3 full AA. Optional real WhatsApp absent.

DECISION: exact merchant allocation and independent human approval remain
mandatory. Do not add money tolerance, fake conversations/tool events or raw PII
logs to satisfy a feature checkbox. Metadata signals only lower trust. Real model
accuracy, current device/audio/RTL/accessibility, fresh APK, complete V1-V5/reset
kit, full HTTP/Firestore/load and independent review/pilot/submission are pending.
Legacy migration remains read-only planning; no old records were changed.

## Collected final backend results

- .venv/Scripts/python.exe -m pytest api/integration/test_private_sales_context_integration.py -k memory -q:
  EXIT0,5 passed,5 deselected. Firestore cases deliberately not counted.
- .venv/Scripts/python.exe scripts/project.py eval: EXIT0,60/60,incorrect0,
  duplicateTP20/FP0/FN0/TN40,precision1.0,recall1.0,accuracy1.0. Latest backend-only
  mean reconciliation seconds0.0052327. Synthetic rules/ledger scope only.
- .venv/Scripts/python.exe scripts/project.py e2e-golden: EXIT0,two independent
  runs,3 orders/2 verified/1 held/2 allocations/2 simulated shipments each. Does
  not exercise frontend or actual AI extraction.
- PRD row assertion: all50 unique IDs matched exactly once;43S/6P/1O.

Native settings follow-up: two newly added tests failed before repair. Saving
unrelated rules re-enabled a previously null (disabled) reservation TTL; preview
save omitted approval roles. Native now preserves disabled expiry, exposes an
explicit accessible expiry switch, persists role choices in preview, and offers
business reply-language controls. Test QueryClients use infinite GC timers so
cleanup leaves no pending cache handles; no test timeout/gate weakened. Final
native verify rerun PASSED, EXIT0:45 tests/12 suites plus TypeScript and ESLint.
Retained output: .local/final-native-verify.log. This source change is after the security
scan above; changes are UI controls and synthetic regressions only.

Final post-settings offline scanner: .venv/Scripts/python.exe
scripts/backend_security.py, EXIT0,0findings. The complete directory/history secret
scans passed before this small UI/synthetic-test follow-up; they were not rerun
after it. No scanner failure or missing result is relabeled as passed.

CURRENT_WORK.md, full-feature tracker, client handoff, PRD/readiness reports and
PROGRESS.md refreshed. Same-machine metadata checkpoint regenerated after semantic
notes. No backlog status or human release approval changed.
