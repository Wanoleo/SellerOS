# Web publication attempt - 4 December 2026

Owner confirms source completion and credit/billing setup, and requests this order:
deploy the web app, build the current APK, then submit the actual demo video. The
"new link" referred to the credit-redemption link, not a replacement app/API URL.
Existing project and website remain calcium-petal-480717-v4 and its web.app site.

## Prepared and verified

- Current production client configuration references the existing project,
  Firebase Auth domain and API at
  https://selleros-api-179372533510.asia-south1.run.app.
- `npm.cmd run verify` in web exited 0: generated schema parity, TypeScript,
  ESLint, **83 UI tests**, **9 core tests**, production build.
- Built assets: `web/dist/assets/index-D_6enFmc.js` and
  `web/dist/assets/index-CSWgosWH.css`. Existing nonfatal bundle-size advisory.
- No application source, billing link, runtime secrets or signing material changed.

## Actual deployment results

- Read-only gcloud service describe exited 1: access denied to the existing
  credentials.db and CLI log path. No credential copying, permission changes or
  alternate credential path attempted.
- Hosting-only Firebase deploy with explicit project/config/non-interactive exited
  1. CLI reported Hosting target resolution assertion. Filtered diagnostics showed
  `InvalidArgumentError: invalid onError method` on project/IAM network requests,
  followed by EPERM writing its existing configstore. No deployment success.
- Most recent local worker deployment receipt is dated 3 December. It does not
  establish that the latest backend is deployed. Do not publish or test the new
  web as a fully accepted connected app without confirming current backend release.

## Operator continuation

The owner already approved billingAccounts/0145F3-B8D7DE-8E6FBE. Run in the user's
normal signed-in PowerShell, not this restricted tool session:

```powershell
cd D:\SellerOS
& .\scripts\deploy-live-worker.ps1 -DeployWeb -ReviewedBillingAccount billingAccounts/0145F3-B8D7DE-8E6FBE
```

This is the existing coordinated backend/worker/web deployment path and retains
its billing, membership, index readiness, verification and image-digest checks.
Do not start duplicate builds if it produces a Build ID; reuse that ID using the
existing script option after investigating any later failure. If indexes are still
CREATING, wait for READY rather than bypassing preflight.

After actual deployment output, verify hosted asset identity, sign-in and a
synthetic connected flow. Then build the APK using the existing signing key and
production profile. No fresh APK, recording, upload or submission is claimed by
this attempt. Existing APK and all uncommitted source remain preserved.
