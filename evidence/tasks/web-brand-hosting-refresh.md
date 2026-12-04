# Web branding Hosting refresh - 4 December 2026

The user authorized publishing the updated local web UI to the existing Firebase
Hosting site after confirming the live site still showed the older logo/UI.

## Verified build

- Production configuration points to the existing Cloud Run API and Firebase project `calcium-petal-480717-v4`.
- Firebase Hosting serves only `web/dist`; this attempt targeted Hosting only, without backend, rules or mobile changes.
- Schema parity, TypeScript and ESLint passed.
- 57 UI tests and 9 core tests passed.
- Production build passed; assets include `index-BhjWq3i3.js`, `index-B8WwOhxw.css`, the generated logo and favicon.
- Current npm dependency audit: zero known vulnerabilities. Audit report is ignored at `.local/web-hosting-dependency-audit.json`.
- Existing nonfatal bundle-size advisory remains.

## Deployment attempt

Command: `firebase deploy --only hosting --project calcium-petal-480717-v4 --config firebase.json --non-interactive`.

Result: exit 1, `Authentication Error: Your credentials are no longer valid. Please run firebase login --reauth`.
The subsequent Hosting target assertion was secondary to the failed authentication.
No successful release or updated hosted assets were confirmed. Do not report the
latest UI as deployed. No account tokens were printed, modified or requested.

## Resume in the user's normal terminal

```powershell
firebase login --reauth
firebase deploy --only hosting --project calcium-petal-480717-v4 --config firebase.json
```

The already verified build is ready in `web/dist`. After successful deployment,
compare the served asset names and logo with the local build, check login rendering
and perform authenticated browser acceptance. Refresh an existing tab to load
the new entry document.

Separately, the user reports the Android APK was built, installed on a phone and
working. This is user-reported acceptance, not an independent device test.
