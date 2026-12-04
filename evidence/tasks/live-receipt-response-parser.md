# Live receipt response compatibility and safe diagnostics

Operator observed extraction job 7f97d38ea13ad2c572d2d4b238c7d38090e12b4e64632b3c1b00ca08647ae40c
reserve an AI attempt then enter waiting_human. No provider response or receipt
payload is available here; the exact cause of that hosted attempt is unconfirmed.

Found and reproduced a transport defect: the previous text-part equality check
rejected documented optional thoughtSignature metadata and explicit thought=false.
The three positive regression cases failed before the patch. Allow these fields
only with validated types, read text only, and continue rejecting thought=true,
functionCall, unknown fields and malformed metadata. No tools are executed.

NeedsHumanJobError now carries an allowlisted reason persisted in the job error
code. Distinguish incomplete/malformed/oversized/unsupported responses, missing
or invalid receipt fields, invalid voice fields and exhausted budgets. Unrecognized
exception text becomes needs_human; no raw response, signature or receipt is stored
in diagnostics. Lifecycle, payment rules, attempt limits and tenant fences remain.

Primary reference: https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/thinking/thought-signatures
documents signatures on final text parts even without function calls.

Verification: regression cases cover valid metadata, rejected tools/thoughts/bad
signature types, persisted reason and suppression of private exception text.
Full backend verification result recorded after execution below. Tests use fake
provider responses only. Hosted repair requires a new image; old waiting_human
tasks are not automatically retried. Mobile and web untouched.

Full verification: 475 unit tests passed; Ruff lint/format, mypy (145 source
files), offline security checks and secret scans passed. Existing Starlette
TestClient deprecation warning remains unrelated to this change.

Operator built e5975f10-d16d-499a-8b87-0f37621b01e9 and worker execution
selleros-worker-k9rnp completed. Redeployment then stopped before API update:
Scheduler update requires --update-headers, while creation uses --headers.
Corrected the script to select the flag for its action; syntax parsed locally.
Reuse this new build for operator retry. No backend rebuild needed for this fix.
