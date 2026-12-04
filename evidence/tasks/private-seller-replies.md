# Private seller replies - 4 December 2026

Continued the existing user-assigned full-feature backend/security work while
preserving Antigravity's exclusive client paths. No commits, cloud writes,
credentials, pushes or deployment.

## Finding and change

Incoming customer messages already used encrypted text envelopes, but seller
takeover replies were persisted in plaintext in conversation history, latest-reply
text and idempotency snapshots. With a configured conversation vault, new human
replies now store a marker plus encrypted text bound to seller, conversation,
reply ID and purpose. Reply ciphertext counts toward the history byte budget.

Authorized reads/listing/retries decrypt into response-only copies. Missing/wrong
keys fail closed; mutation paths validate existing encrypted history before any
write so a wrong-key failure cannot first commit a reply or takeover change.
Owner exports decrypt incoming messages and human replies and remove ciphertext
fields from their output. Public response schemas remain unchanged. Production
construction already requires the explicit customer encryption key; the existing
unkeyed synthetic test mode is preserved.

No old data migration is implied. New writes are covered; legacy plaintext data
requires an independently reviewed migration before real-user readiness.

## Verification

- Tests were added and observed failing before the fixes.
- Broader core suite (`api/tests/domain`, payments, jobs, sales, contacts,
  negotiation, customer context, operations, backend completion, private replies):
  **118 passed**.
- Conversation/message/contract regression suite: **39 passed**, including current
  OpenAPI snapshot equality and unchanged public schemas.
- `api/integration/test_private_sales_context_integration.py -k memory`:
  **3 passed, 3 deselected**. Firestore cases are present but not run here; this is
  explicitly a memory-only subset, not an emulator gate.
- Backend ruff check/format and mypy: passed (194 source files).
- Offline security check: zero findings. Directory and git-history gitleaks scans:
  passed with no leaks found.

Private-reply tests cover raw conversation and replay storage, codec roundtrip,
restart/retry, changed-body rejection, tenant separation, wrong/missing key with
no committed mutation, moved ciphertext rejection, authorized export and exclusion
of ciphertext from public response schemas.

The first broader command also selected an existing HTTP privacy test and stalled
in Windows socketpair creation. Diagnostic stack confirmed the same localhost
environment blocker; it was interrupted. No full-gate pass is claimed. The later
118-test command deliberately names non-HTTP service/domain files and is labeled
as a targeted suite.

## Current requirement coverage

`evidence/audit/FEATURE_READINESS_CURRENT.md` now lists all 50 unique PRD IDs.
Coverage was checked against `docs/PRD.md`; it distinguishes source candidates,
partial scope, simulations and outstanding acceptance. It does not mark work
merged or released. The historical baseline matrix remains preserved.

## Open privacy limitation

FINDING: chat-retention cleanup currently removes incoming-message documents but
does not retire reply tuples or historical conversation replay snapshots. Fixing
this needs a bounded replay-safe cleanup path and parity tests, while preserving
append-only audit metadata. The encryption repair does not establish complete
retention or real-user readiness. See the current readiness matrix.

Full HTTP/Firestore validation, real-model/device acceptance, Antigravity handback,
fresh APK and independent release review remain pending. No alternate socket or
network-policy bypass was attempted.
