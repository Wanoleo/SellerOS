# Final local integration and submission run

Implementation entry points added4December2026. This is a run guide, NOT a record
of successful acceptance. Keep existing worktree; no reset, deploy, push or commit
is authorized by this guide. Existing5173 service may already be SellerOS: do not
start a second strict-port process or kill/restart it automatically.

## What to open

Sign into the connected web or native app and open Settings. New controls:
- Privacy notice and fresh password confirmation for owner-only operations.
- Web retention settings; native existing retention settings.
- Paged private data export/download or explicit native share sheet.
- Gated resumable workspace erasure (server policy remains authoritative).
- Staff membership list, explicit existing-UID staff grant, revoke/restore. No
  account creation/email invitation, owner transfer or owner deletion.
- Connected synthetic demo workbench, gated to an enabled synthetic seller.

Use an isolated synthetic workspace. Confirm additive setup, wait for real worker
quotes, refresh, explicitly confirm each quoted customer order, refresh until
orders exist, then submit shared Ali/Sara receipt and Bilal receipt. Observe actual
worker results in activity/jobs. New setup adds its own product/customer/record IDs
and does not clear or alter old data. Prepare requires a recently generated time;
reload the page for a fresh setup intent if it has been open over a day.

Curveball: open a held order, review sender last-four against the synthetic merchant
record1234, and explicitly submit human evidence review. ForV4, the workbench has
an explicit late-record import. Payment engine, exact allocation and separate
human approval still decide eligibility; extraction errors stay errors/holds.
Approve each eligible order through its usual order screen, then simulated dispatch.
No model/worker success is assumed by the setup buttons.

## Combined final checks

From D:\SellerOS in the existing environment:

```powershell
.\.venv\Scripts\python.exe scripts/project.py verify
.\.venv\Scripts\python.exe scripts/project.py test
.\.venv\Scripts\python.exe scripts/project.py eval
.\.venv\Scripts\python.exe scripts/seed_demo.py --scenario all
npm.cmd run verify --prefix web
npm.cmd run verify --prefix mobile
npm.cmd run test:e2e --prefix web
```

project.py lint/unit now include both clients; frontend dependencies must already
be installed from lockfiles. Full HTTP/emulator/browser checks remain subject to
actual local environment availability; missing dependencies and timeouts are not
passes. axe-core4.14.1 is installed and locked. The user completed all four
EN/Urdu desktop/mobile preview accessibility cases:4passed in18.4seconds.
See evidence/audit/ACCESSIBILITY_PREVIEW_PASS_2026-12-04.md. To repeat after relevant UI changes:

```powershell
cd D:\SellerOS\web
npm.cmd run test:a11y -- --workers=1
```

The new dedicated `npm.cmd run test:connected --prefix web` is separate from preview
browser tests. It fails, rather than skips, when not configured. It requires a
running local API/web/worker, an isolated synthetic Firebase account with .invalid
email and demo-/synthetic- seller ID, and these operator-provided environment values:
SELLEROS_SYNTHETIC_ACCEPTANCE=1, SELLEROS_TEST_EMAIL, SELLEROS_TEST_PASSWORD,
SELLEROS_TEST_SELLER, SELLEROS_TEST_API_URL, SELLEROS_TEST_WEB_URL. Never put real
credentials in source/logs. This test performs explicit synthetic customer
confirmation, guarded negative dispatch, human sender review, draft approvals and
simulated dispatch; it must only target isolated synthetic data.

## Other added operator entry points (not executed)

`python scripts/load_acceptance.py --seller synthetic-example --confirm-synthetic`
asks interactively for a synthetic token and measures local read-only traffic at
5requests/sec for10minutes,20-worker cap. Shorter runs fail the complete-target gate.
It is NOT proof20seller tenants, mutating load, replica recovery or staging capacity.

`python scripts/run_extraction_benchmark.py --allow-live --project PROJECT --model
MODEL --max-calls 32` is for an explicitly budget-authorized human operator only.
Use a supported configured model from its --help choices. It obtains operator
credentials at runtime, uses audited fenced memory jobs and existing Gemini
extractors, never reads expected labels into prompts, and writes actual outputs
and a scored report. No agent has executed it. Existing AI report remains0/32.
It supports receipt/chat/voice inputs, but the current corpus still lacks recorded
human voice cases and full price/address scoring. Do not count scaffolding as
measured model quality. Actual usage may incur provider charges.

## Remaining decisions and human evidence

Amount-tolerance policy and public WhatsApp callback-auth exception remain
unresolved; exact payment matching remains and sandbox channel stays off/unwired.
Four full adaptive agent loops are still narrower than the architecture describes.
Do not enable erasure or real users before privacy/restore/consent approval.
Independent review, current staging smoke, actual eligibility/credits, public
repository readiness, backup video and submission confirmation remain human work.
See SECURITY_REVIEW.md/PILOT.md and evidence/handoff/CURRENT_WORK.md. No new APK,
live-model, WCAG, release or submission success is implied by these commands.
