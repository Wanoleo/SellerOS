# SellerOS backend and web audit - 3 December 2026 PKT

## Scope and outcome

User-authorized audit and fixes for the backend, website, and build/deployment
configuration. `mobile/` was excluded from implementation and testing and left
untouched for Antigravity. No deployment, cloud provisioning, real customer data,
paid model calls, commits, or pushes were performed.

Reviewed application composition, authentication/tenant membership, admission and
quotas, payment/reconciliation and dispatch boundaries, evidence ingestion,
background worker registration, reporting, browser requests/retries, receipt
workflows, and container/hosting configuration. This is a source and local
regression audit, not a certification of every possible defect or production IAM.

## Findings fixed

| Finding | Fix | Regression coverage |
|---|---|---|
| Manual receipt claims left the parent order/graph showing the previous version and payment state | Notify the parent after a claim commits; reload authoritative order and graph; distinguish claim acceptance from extraction acceptance | Receipt workflow callback test |
| A timed-out manual claim could be edited into a different request before its outcome was known | Retain the original typed payload, lock fields, and offer an exact retry; keep uploaded evidence fixed to the intake | Ambiguous claim retry test and locked upload assertion |
| Encoded dot segments could pass the API client's literal path check and be normalized outside the intended tenant path | Decode/validate the path before requesting a token; reject traversal, nested encoding, backslashes, fragments, and control characters | Encoded traversal test; backend membership remains independently enforced |
| HTML/null/empty gateway responses became misleading network failures | Preserve HTTP status/request ID for malformed error bodies without displaying raw diagnostics; accept 204/205 success without JSON parsing | Gateway, null-error, empty-success, and retained-key tests |
| UTC conversion of extreme timestamps and PKT report dates raised uncaught overflow errors | Return validation errors; CSV reports the invalid timestamp per row | Boundary timestamp/CSV/report-date tests |
| Individually valid order amounts could aggregate beyond JavaScript's exact integer range | Refuse unsupported report totals with a safe `report_overflow` error rather than send rounded financial values | Maximum single value accepted; overflowing sum rejected |
| Unexpected errors caught outside CORS middleware were unreadable to the allowed website | Attach allowlisted CORS and request-ID exposure to the sanitized 500 fallback | Allowed origin gets safe error; untrusted origin gets no CORS grant |
| Local Docker contexts could include the separate mobile dependency tree | Exclude `mobile` in root `.dockerignore` | Configuration inspection; remote build already uses an API-only upload allowlist |

All new logic regressions were reproduced as failing checks before their fixes.
One initial report-date test incorrectly expected `date.max` to overflow; that
expectation was removed because its PKT-to-UTC interval is representable.

## Validation

- Backend Ruff, formatting, strict mypy, unit/API tests: **441 passed**.
- Auth/Firestore/Storage emulator integration suite: **78 passed** after the
  final backend changes.
- Web contract parity, TypeScript, ESLint, and production build: **passed**;
  **46 component/unit tests and 9 API/money runtime tests passed** after the
  final frontend changes.
- Dependency audits: pip-audit found no known vulnerabilities in installed
  non-editable packages; npm audit found zero vulnerabilities in `web/`.
- Gitleaks working-tree/history and offline backend checks: no findings.
- Synthetic backend golden flow: passed twice (3 orders, 2 verified with
  allocations, 1 held, 2 explicitly simulated shipments).
- Synthetic rule/ledger evaluation: **60/60**, zero incorrect verifications.
  This does not measure live OCR, speech, or model accuracy.
- Concurrency/lease/fencing reliability: **20 runs**, 8 selected tests passed per
  run; no financial or fencing rules were weakened.
- Standalone headless Chrome acceptance at 1440px and 390px: preview navigation,
  unverified-order dispatch guard, Urdu RTL, no horizontal overflow, no page errors.
- Existing Playwright desktop/mobile assertions also completed successfully;
  its Windows web-server cleanup hung, so that runner was interrupted. The
  standalone browser run completed with exit 0 and closed its browser normally.

## Outstanding completion and release work

1. **Live AI is not integrated.** `api/production.py` registers only
   `INVESTIGATE_CLAIM`. Receipt extraction, voice transcription and sales-message
   provider handlers remain separate implementation work. `LLM_MODE=live` is a
   configuration guard, not proof that these adapters exist. Renewed credits will
   not automatically implement them.
2. **Worker operation must be configured and verified.** The worker CLI exists;
   a continuously running or scheduled production worker has not been established
   by this audit. Register reviewed handlers, arrange execution, and prove that
   accepted jobs drain with safe retries and failures.
3. **Hosted acceptance remains pending.** After restoring authorized resources,
   deploy the reviewed image/site and smoke-test login, receipt ingestion,
   merchant import, investigation, explicit approval, and simulated fulfillment.
   Confirm live IAM, indexes, budget limits and rollback separately.
4. Courier and outgoing messaging are intentionally simulated. Privacy erasure
   must remain disabled until the documented cloud retention/restore checks pass.
5. Complete Urdu copy and broad accessibility/device testing remain follow-up
   work. The existing ~505 kB frontend bundle warning and TestClient/httpx
   deprecation warning remain non-blocking local warnings.

The mobile app/APK, live-provider accuracy, production capacity, and external
service delivery are not certified by these results.
