# Live web deployment - 4 December 2026

Owner supplied successful output from the guarded normal-terminal deployment:

- Billing, owner membership and required index READY preflight passed.
- Verification passed: 724 backend tests, 83 web UI tests, 9 core tests, 48 native
  tests, lint/types and directory/git secret scans. Full Firebase emulator and
  independent release review are separate gates, not established by these counts.
- Cloud Build: `7fb94ffd-866d-45c1-9178-8040f1738a98`.
- Image: `asia-south1-docker.pkg.dev/calcium-petal-480717-v4/selleros/api@sha256:f7a4e0608837678467391eb8e77642cac8ef59c5b0252075d95ca3b9e7eecff0`.
- Worker deployed and execution `selleros-worker-8l6v7` completed successfully.
  Success does not prove a receipt/model job was queued or processed.
- API revision `selleros-api-00008-npl` serves 100% of traffic.
- Firebase Hosting finalized/released the new version and printed Deploy complete.
- Script API health check succeeded. Recurring `selleros-worker-tick` is enabled
  every minute; pause it after demo/testing using the existing printed command.

Independent public checks in this session succeeded: API /health status=ok;
served website references `index-D_6enFmc.js` and `index-CSWgosWH.css`, matching
the verified local build. Owner separately confirmed sign-in and the connected
dashboard work. This is not a full live payment/dispatch/extraction acceptance run.

Live web: https://calcium-petal-480717-v4.web.app
API: https://selleros-api-179372533510.asia-south1.run.app

## Android stage started

Preserved the previous APK at
`.local/artifacts/SellerOS-internal-before-20261204-213202.apk`. Confirmed existing
keystore/signing metadata files exist without printing them. Started the normal
builder with the existing SDK and signing directory, without SkipChecks/Offline.
Native verification passed 48 tests and Gradle 9.4.1/JDK21 started. Actual final
APK result and signature comparison must be collected before claiming success.
No recording, video upload or submission is established by this evidence.

## Completed Android build and artifact checks

Builder exited 0: BUILD SUCCESSFUL in 3m7s, 545 Gradle tasks (37 executed).
New artifact: `.local/artifacts/SellerOS-internal.apk`, 53,064,111 bytes.
SHA-256: `757ce8cd4d7877a6b59643b08dac12f2a51acee3a30c470e77da23144fddb562`.
Both APKs passed apksigner verification and share the exact V2 signer certificate;
no replacement key was created. Public fingerprint and artifact metadata are in
`evidence/submission/ANDROID_BUILD_RECEIPT.json`. The first comparison expected an
older apksigner output label and matched no rows; corrected parsing of the actual
V2 certificate labels confirmed matching signatures, not an actual key mismatch.

AAPT reports package com.selleros.mobile, version0.1.0/code1, minSDK24/target36,
ARM64 and ARMv7. The packaged JavaScript bundle contains the production API/project
and no keystore files are packaged. Production mode/emulator-off validation passed.
This establishes a new signed internal APK, not physical-device acceptance or a
Play Store release. Owner must install/check it before mobile demo footage.
Recording outline: `evidence/submission/RECORD_DEMO_NEXT.md`.
