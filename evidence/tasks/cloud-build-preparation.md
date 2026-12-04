# Cloud build preparation — 2 December 2026

Scope: prepare the backend container build for the event-credit project after the
user created Artifact Registry repository `selleros` in `asia-south1`.

## Changes

- Root `cloudbuild.yaml` builds with `api/Dockerfile` using the repository root as
  context and publishes `asia-south1-docker.pkg.dev/$PROJECT_ID/selleros/api:$BUILD_ID`.
- `.gcloudignore` limits uploads to backend files and build configuration, excluding
  frontend, local environment files, caches, tests and common credential filenames.
- Removed the Firebase browser API key from ignored `web/.env.production.local`
  after the required scanner flagged it. The frontend must receive
  `VITE_FIREBASE_API_KEY` through its build environment before a production build.

## Validation

- Backend Ruff, formatting and strict mypy passed.
- All 432 backend unit/API tests passed; one existing Starlette/httpx deprecation warning.
- The first `verify` run failed at Gitleaks on the local Firebase browser key.
  After removing that key, `project.py security` passed: offline checks and
  redacted Gitleaks source/history scans reported no leaks. Earlier lint/unit
  results are unchanged; no backend source was modified.
- `gcloud meta list-files-for-upload` succeeded; inspected upload paths contained
  backend source/configuration, with no frontend, local environment or secret files.
  The restricted process could not write the SDK's user-profile diagnostic log;
  this did not prevent upload enumeration.

## Boundaries

No cloud build, image upload, deployment, credential access, commit or push was run
by the assistant. Remote build success, runtime IAM, secret bindings, worker setup,
live Gemini handler integration and deployed smoke tests remain unverified.
The current production factory only registers the deterministic reconciliation
handler; setting `LLM_MODE=live` alone does not implement Gemini integration.

## User-operated deployment and initial smoke test — 3 December 2026 PKT

The user supplied Cloud Build SUCCESS for build
`2ad10706-a109-46d1-8a43-f3326616920f`, image digest
`sha256:a4af17e83efbf5e29a94488ef51da41e89ff6332996b8f26fb1cfcf0daca4d30`.
The subsequent console screenshot shows revision `selleros-api-00001-vtg`
ready with 100% traffic in `asia-south1`, concurrency 8 and timeout 60 seconds.
Earlier no-build/no-deployment boundaries describe assistant actions at preparation
time; the user has now performed those cloud actions.

Assistant independently issued unauthenticated read-only HTTP requests to
`https://selleros-api-179372533510.asia-south1.run.app`:

- `GET /health`: 200, `{"status":"ok"}`.
- `GET /sellers/selleros-demo/orders`: 401, `Bearer authentication required`.

These checks establish startup/reachability and rejection of a missing token.
They do not verify authenticated Firestore access, tenant isolation against live
data, receipt storage, signed URLs, worker execution or Gemini integration.
