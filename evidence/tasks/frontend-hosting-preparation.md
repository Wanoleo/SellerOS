# Frontend Hosting preparation — 3 December 2026 PKT

Scope: connect the existing React frontend to the user-deployed Cloud Run backend
and prepare the first Firebase Hosting deployment. No cloud deployment performed
by the assistant.

## Changes

- Root `firebase.json` serves only `web/dist`, rewrites SPA routes to `index.html`,
  adds basic response headers and cache settings for hashed assets and index HTML.
  The existing `api/firebase.json` emulator configuration is unchanged.
- Ignored `web/.env.production.local` selects project `calcium-petal-480717-v4`
  and API `https://selleros-api-179372533510.asia-south1.run.app`.
- When no explicit browser API key is provided in a production build, sign-in loads
  the public project configuration from same-origin `/__/firebase/init.json`.
  Both project ID and auth domain must match the configured project, and the
  response must include a nonempty key. Missing/foreign configuration fails closed.
  No key is embedded in source or build files. Local development retains emulators.
- Auth initialization is asynchronous and shared across simultaneous callers;
  a failed initialization can be retried without allowing a fake fallback.

## Verification

- Added configuration tests before implementation; initial run failed on the
  missing module, then passed after implementation.
- `npm --prefix web run verify`: schema parity, strict TypeScript, ESLint,
  44 Vitest tests, six core tests and production build passed.
- `python scripts/project.py security` using `.venv` passed: offline checks and
  source/history Gitleaks scans found no leaks.
- Live API CORS preflight from the planned `.web.app` origin returned HTTP 200
  with the exact allowed origin and Authorization header support.
- Before first Hosting deployment, public `/__/firebase/init.json` returned 404.
  Its live response and authenticated browser flow must be verified after deploy.
- Build reports a nonfatal bundle-size advisory (approximately 502 kB JS before
  gzip). Browser acceptance and current dependency audit are separate gates.

## Next action

From the SDK shell in `D:\SellerOS`, the user can deploy with:

```
firebase deploy --only hosting --project calcium-petal-480717-v4 --config firebase.json
```

After deployment, verify the Hosting configuration endpoint without logging keys,
then sign in manually and check authenticated seller reads. The app's seller ID is
`selleros-demo`. User passwords and tokens must not be added to repository evidence.
Worker execution, live Gemini handlers and full release acceptance remain pending.

## First user-operated Hosting deployment

The user supplied successful Firebase Hosting deployment output for
`https://calcium-petal-480717-v4.web.app` (three generated files).
Independent unauthenticated read-only checks then confirmed:

- `GET /`: 200, application root and built asset references present.
- `GET /__/firebase/init.json`: 200, expected project ID and auth domain match,
  with a nonempty API key. The key value was not printed or stored in evidence.

Browser sign-in, authenticated tenant reads and full workflows are still pending;
HTTP success alone does not establish their correctness.
