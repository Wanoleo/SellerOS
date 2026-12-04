# Live app, Android update, then demo recording

User explicitly authorized this order on 4 December2026. Earlier no-deploy wording
is superseded for the existing SellerOS synthetic hackathon deployment.

## 1. Existing cloud app

Run from a normal signed-in PowerShell terminal:

```powershell
cd D:\SellerOS
& .\scripts\deploy-live-worker.ps1 -DeployWeb -ReviewedBillingAccount billingAccounts/0145F3-B8D7DE-8E6FBE
```

The existing script checks billing, owner membership and indexes, runs verification,
builds the API image, updates the worker/API and deploys Firebase Hosting. It may
update worker IAM/scheduler configuration. It stops on failure; do not skip checks.
Use its actual build/revision receipt, then test the live app with synthetic data.
The agent's read-only gcloud service inspection failed with WinError5 on the existing
credentials.db; no credentials copied or permissions changed.

Live web: https://calcium-petal-480717-v4.web.app
API health: https://selleros-api-179372533510.asia-south1.run.app/health
Health alone does not prove authenticated end-to-end behavior.

## 2. Android update after cloud success

Existing artifact found at .local/artifacts/SellerOS-internal.apk,52,899,143bytes,
timestamp predates current changes. This is NOT a newly built submission APK.
Preserve a copy before the builder replaces it. Reuse the existing signing key.
Production profile and Android toolchain validation passed with -ValidateOnly;
this did not build an APK.

```powershell
cd D:\SellerOS
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-mobile-apk.ps1 -SdkPath "D:\SellerOS\.local\android-sdk" -SigningDirectory "C:\Users\KKT\AppData\Local\Temp\SellerOS-private-signing"
```

Do not use -Offline or clean caches. New output is
.local/artifacts/SellerOS-internal.apk only AFTER a successful build.
Verify its signature/hash, install as an update with the same signing key, then
check sign-in, workspace, current Settings, one order and receipt upload on-device.
Do not distribute the keystore or signing.json. Do not uninstall to hide a failed
update without first deciding how to preserve any device-local data.

## 3. Record an actual demonstration

Use docs/DEMO_SCRIPT.md for the five-minute sequence. Record only synthetic data.
Prepare the signed-in app before recording; keep passwords, tokens, console logs
and private browser tabs out of the frame. Browser preview must be called preview;
use the connected deployed app for live integration claims.

Suggested narration:

"SellerOS helps small Pakistani sellers manage orders and payment claims. A
screenshot is a claim, not proof. Gemini extracts information; deterministic code
checks merchant records and allocations. Here two claims share evidence, so they
are held for review. After valid merchant evidence resolves the claim, payment
can become verified. Dispatch still needs separate human approval. Courier and
channel demonstrations are labeled simulations. The same workspace is available
through English and Urdu web and Android interfaces."

Show a real blocked dispatch and the actual human approval path. If a live step
fails, disclose it; never splice a preview into a claimed connected execution.
Include the Android build only after it is installed and working. Finish with
the actual measured60/60 deterministic evaluation and4/4 preview accessibility
results, with their scope stated. Do not claim live Gemini benchmark accuracy.

Upload the actual recording to Google Drive, allow intended judges to view it,
check the link signed out, and add that exact link to the submission. No recording
or upload has been performed merely by writing this plan.
