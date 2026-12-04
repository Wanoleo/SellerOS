# Branding, connected mobile app and system audit — 3 December 2026

## Implemented

- Generated an original orange SellerOS S/parcel/checkmark symbol. The transparent master is in `assets/brand/selleros-mark-master.png`.
- Applied optimized assets to the web sidebar, sign-in, favicon and startup loader, and to mobile headers, sign-in, branded loader and Android launcher/adaptive icons.
- Added a mobile sign-in screen with empty account/password fields, password visibility, workspace selection, English/Urdu copy, explicit synthetic Preview entry and release-hidden developer connection settings.
- Added web loading markup before JavaScript starts, plus the branded React startup loader. Mobile uses its branded loader during session initialization and has native splash/icon configuration.
- Added a short-lived desktop mouse trail: fine mouse pointers only, no input interception or telemetry, no trail over fields, and disabled for reduced motion/touch.

## Connected configuration

The ignored local production profile points to the existing Cloud Run API
`https://selleros-api-179372533510.asia-south1.run.app`, Firebase project
`calcium-petal-480717-v4`, workspace `selleros-demo`, and disables Firebase emulators.
The live public health endpoint returned `{"status":"ok"}`.

Firebase client configuration is fetched from the matching Firebase Hosting origin
and checked against project/domain. No static Firebase key or account password is
embedded in the release profile. Production backend selection is pinned to the
configured HTTPS origin. The new login uses the existing Firebase email/password
account and server seller membership; it does not create users or bypass roles.

## Audit findings resolved

1. Mobile's old full Firebase package pulled unused Firestore/gRPC dependencies
   with four high advisories. Replaced it with the narrower app/auth packages
   already used by web; native and web bundles compiled successfully.
2. Updated vulnerable glob/minimatch transitive versions through targeted pinned
   overrides, retaining Expo SDK 58. Current npm audit has zero advisories. These
   include major transitive updates, so prebuild, tests and all-platform JS export
   were checked; full native linkage remains blocked below.
3. Temporary static public Firebase config tripped the strict secret scanner.
   Removed those copies and implemented validated runtime config loading. No scan
   rules were weakened. Final directory and git scans are clean.
4. Added API-origin validation before token access; public cleartext hosts,
   credential-bearing URLs, paths, queries and fragments are rejected.
5. Fixed task callbacks reaching a departed session and GET status polling being
   treated as a new submitted task. Clients are recreated with identity changes
   and old callbacks are deactivated. Regression tests cover late responses.
6. Removed generated Android release's default debug-key signing. A config plugin
   preserves private internal signing, disables backups/release cleartext traffic
   and removes unused microphone/overlay permissions.

## Checks

| Check | Result |
|---|---|
| Backend Ruff / formatting / mypy | Passed; 155 source files checked |
| Backend unit tests | 520 passed |
| Firebase emulator integration tests | 84 passed |
| Web TypeScript / ESLint / schema parity | Passed |
| Web UI tests + core tests | 57 + 9 passed |
| Mobile TypeScript / ESLint / tests | Passed; 33 tests |
| Total distinct automated test cases | 703 passed |
| Backend dependency audit | No known vulnerabilities; editable project itself skipped by pip-audit |
| Web dependency audit | 0 advisories |
| Mobile dependency audit | 0 advisories, down from 24 |
| Secret scans: directory and git | No leaks found |
| Mobile route signatures vs OpenAPI | 53 checked, zero method/path mismatches |
| Expo native dependency compatibility | No mismatches against installed SDK's bundled versions |
| Expo prebuild | Android source generation passed |
| Expo production JS exports | Web, Android Hermes and iOS Hermes passed |
| APK build script | PowerShell syntax and profile/toolchain-location preflight passed |
| Browser inspection | New web/mobile login and branding rendered without page errors; explicit Preview entry works |
| Mouse trail | Paints on desktop; reduced-motion setting hides it |

Existing non-blocking warnings: FastAPI/Starlette test-client deprecation and the
web bundle's 500kB advisory. They are not test failures or claims of runtime safety.

Static route comparison is not full runtime body-schema validation. Dependency
audits report known advisories at audit time, not a security certification.

## APK blocker — no APK artifact produced

The local JDK 21 and Android SDK were located and native sources generated.
Using the environment's standard HTTPS proxy resolved the initial direct-Java
connection error. Gradle 9.4.1 downloaded and the shared React Native/Expo build
modules compiled, with TLS verification enabled. The tool then terminated the
build with: `Network access to "https://dl.google.com:443" was blocked by policy.`
No alternate download route was attempted after that policy block. The packaged
APK could not be created. The `.hbc` exports are bytecode bundles, not installers.

The tested build entry point is `scripts/build-mobile-apk.ps1`. It checks the
mobile source, validates the connected production profile, downloads dependencies,
creates private signing material outside the repository and builds a standalone
ARM release APK. It stops on failure and only reports success if the APK exists.

From a normal terminal in `D:\SellerOS`, retry with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-mobile-apk.ps1 -SdkPath "D:\SellerOS\.local\android-sdk" -SigningDirectory "C:\Users\KKT\AppData\Local\Temp\SellerOS-private-signing"
```

Expected output after an actual successful build is
`.local/artifacts/SellerOS-internal.apk`. See `mobile/ANDROID_BUILD.md` for SDK,
signing and device acceptance details. A new internal signing key and metadata
were backed up outside the repository in the private signing directory above.
They must be moved to a permanent private backup before temporary files are
cleared. No signing passwords or key contents were printed or added to git.

## Remaining acceptance

Follow-up: the normal-terminal retry exposed the old builder's persisted
loopback proxy (`127.0.0.1:49194`). Fixed the builder to migrate only its exact
legacy settings and use invocation-scoped proxy flags, restoring JAVA_OPTS at
exit. The actual stale settings were removed by the validated preflight.
PowerShell regression checks passed for LF/CRLF cleanup, preservation of unrelated
and custom settings, idempotence, absent/current proxy flags and invalid proxy
rejection. Production profile/toolchain preflight passed. No Android download was
retried through an alternate route after the environment policy block.

- Installable APK/native linkage is unverified until Gradle dependencies can be downloaded and compilation completes.
- Real account sign-in, image upload and payment/approval flow on a physical Android device need authenticated acceptance. A public health check does not establish those results.
- No deployment, cloud resource changes, Git commit/push, paid model calls or Play Store submission were performed.
- Courier and channel integrations remain honestly simulated. Payment verification and dispatch approval remain server-authoritative and separate.

Screenshots: `brand-web-login.png`, `brand-web-overview.png`,
`brand-web-preloader.png`, `brand-mobile-login.png`, `brand-mobile-overview.png`.
Captured workspace data is synthetic Preview data.
