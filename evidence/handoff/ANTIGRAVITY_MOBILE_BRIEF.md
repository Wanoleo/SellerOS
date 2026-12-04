# SellerOS mobile assignment and paste-ready prompt

Open D:\SellerOS in Antigravity. Paste the prompt below and attach the approved
desktop concept and the mobile concept preview from this conversation.
The preview guides appearance; repository contracts govern behavior.

---

You are assigned MOBILE-001 by the SellerOS project owner: implement the SellerOS
mobile application, Android first with an iOS-compatible codebase. Work in the
existing D:\SellerOS repository alongside another agent implementing the web,
backend and AI. This is an explicit mobile assignment. Keep work local.

## Ownership and concurrent work

- You may create and edit files only under mobile/. Own its package.json,
  lockfile, configuration, source, tests, example environment and documentation.
- The other agent owns web/, api/, scripts/ and shared root configuration.
- Treat every existing file outside mobile/ as read-only. Do not regenerate the
  backend or root scaffold. Do not edit root AGENTS.md, .gitignore, lockfiles,
  task status, specs, progress log or existing audit evidence.
- Inspect git status before starting and review only your own paths afterward.
  Existing untracked backend files are valuable work, not disposable scaffolding.
- Do not switch branches, checkout, reset, clean, stash, commit, push, merge,
  deploy or change HEAD in this shared working directory.
- Keep dependencies and installation commands inside mobile/. Do not run root
  setup/format/fix commands or change global tooling. Do not kill shared services.
- Write questions/API gaps to mobile/INTEGRATION_NOTES.md with exact endpoint,
  request/response need and user impact. Do not change an API to make a screen work.
- Write progress and command results to mobile/HANDOFF.md. Agents do not share
  chat memory; communicate through these files and the project owner.

## Read first

Read AGENTS.md, docs/INDEX.md, docs/LOOP.md, relevant docs/UI_UX.md,
docs/SECURITY.md, docs/RELEASE.md, api/TEAM_QUICKSTART.md,
api/BACKEND_HANDOFF.md and api/openapi.json. Read current code where needed.
Historical unchecked tasks are not proof the current backend is missing.
Preserve all root safety invariants. Do not edit normative specifications.

## Technology

Use React Native, Expo and strict TypeScript, with Expo Router. Verify current
official documentation and compatible package versions before scaffolding.
Use a mobile-local lockfile; avoid unpinned remote scripts. No mandatory paid
service, cloud build, account creation or production credentials. Prefer local
development. Document device/build limitations honestly, including iOS checks
that cannot be performed on this Windows host.

## Visual direction

Use the approved first desktop concept as the brand reference. Adapt it for
native mobile use; never shrink the desktop layout into a phone or use a WebView.
Calm light interface: white surfaces, background #F7F8FA, text #18202B,
secondary #667085, borders #E7EAF0, restrained indigo #4F46E5.
Verified: emerald, held/review: amber, conflict: red, always accompanied by text
and an icon. Use an 8-point spacing scale, 20px screen padding, restrained
12-16px radii, readable native typography and at least 44px touch targets.
Avoid gradients, heavy shadows, oversized dashboard tiles and decorative charts.
Use safe areas, keyboard avoidance, visible focus and accessible semantics.

Four bottom tabs: Today, Inbox, Orders, More.
- Today: business name, date, compact real summary, priorities, recent activity,
  last updated and a clear route to payment reviews. Never invent analytics.
- Inbox: searchable paginated customer conversations. A conversation opens a
  full-screen chat. Its compact order summary opens an order detail screen.
- Orders: searchable paginated list with filter chips and order detail routes.
- More: Inventory, Merchant records, Activity, Copilot and owner-only Settings;
  show only implemented/supported functions and permission-appropriate actions.
- Order detail: items, total, payment and fulfillment states, readable evidence
  findings, timeline, version and next safe action. Payment review is a dedicated
  drill-down, not a cramped desktop graph. Evidence graph may use an accessible
  relationship list. Separate payment verified from dispatch approval.
- Approval sheet: explain the exact consequence and submit only an explicit
  human action. Server authorization and dispatch guards remain authoritative.
- Login, expired session, empty, loading, error, forbidden, offline and stale
  states are part of the design. Support English and Urdu RTL; preserve Roman
  Urdu in chats. Test RTL layout and mixed-direction money/order identifiers.

## API, security and truthfulness

- Use the existing FastAPI backend and Firebase Auth. Do not build a second
  database/backend, query Firestore directly or embed an AI provider secret.
- Derive types/requests from api/openapi.json, checking actual schemas and paths.
  Firebase bearer tokens go in Authorization headers. Use supported auth-session
  persistence with platform-appropriate protection; do not persist tokens in
  plain application storage or log tokens, customer text, evidence or contacts.
- On sign-out clear seller-scoped query caches and sensitive temporary files.
  A seller change must not display previous tenant data. Server membership rules
  are authoritative; do not let arbitrary client role/seller values grant access.
- Money is integer paisa; format PKR only for display. Never use model output or
  floating-point UI arithmetic as financial authority.
- Writes use Idempotency-Key with the same key/payload for ambiguous retries.
  Use expected versions where required; handle 409 by refreshing and explaining
  the conflict. Do not silently retry a newly versioned financial action.
- Never optimistically mark a payment verified or dispatch completed. A screenshot
  alone never verifies payment. Confirmed merchant records and committed server
  allocation are required. Dispatch also needs explicit human approval.
- Upload evidence only through the documented private API flow. Do not expose
  storage paths/public URLs. Render authorized media with the required headers.
- Voice intake requires mono 16-bit 16 kHz PCM WAV, <=30s and <=1 MiB. Verify the
  recording/conversion path on device. Do not upload AAC/WebM as a renamed WAV.
  If unavailable, disclose the limitation and keep that action disabled.
- Inspect the API's actual event contract before adding SSE. It needs authenticated
  fetch/stream support, cursors, cancellation, bounded reconnect and resume on
  foreground. Never put tokens in URLs. If the native runtime cannot support it,
  use documented foreground polling for supported read endpoints and record it.
- Offline mode must not queue dispatch/payment approvals. Re-fetch current state
  on reconnect. Give pending AI jobs honest queued/running/waiting/failed states.
- Courier and outgoing channel actions are currently simulated: label them
  wherever shown. Do not imply live WhatsApp, bank or courier connectivity.
- Synthetic fixtures may power a clearly labeled development preview mode.
  Keep preview separate from API mode; never silently fall back to fake success.
- For physical Android devices, localhost refers to the phone. Document a
  configurable LAN API URL, reachable emulator hosts, Windows firewall and cleartext
  development settings scoped to local builds. Do not weaken production transport.

## Implementation sequence and verification

1. Report existing mobile files, owned paths and integration gaps in mobile/.
2. Build tokens, navigation and polished Today/Inbox/Order detail screens with
   labeled synthetic preview data. Save screenshots for visual review.
3. Wire emulator authentication and supported APIs, then remaining mobile screens.
4. Add meaningful tests for money formatting, auth/tenant cache isolation, guarded
   actions, stale/409 handling, idempotent retries and loading/error behavior.
5. Run mobile-local typecheck, lint and tests. Exercise a real Android emulator
   or physical device when available: sign-in -> conversation -> order -> held
   evidence -> merchant match -> human approval -> simulated dispatch.
6. Check 360px layouts, safe areas, keyboard, RTL, screen-reader labels and touch
   targets. Record passed, failed and unrun checks with actual commands/results.
7. Deliver mobile/README.md for launch, .env.example without secrets,
   HANDOFF.md and INTEGRATION_NOTES.md. Document remaining work plainly.

Proceed within mobile/ without requesting routine implementation permission.
If a shared-file change is required, document the exact proposed change and
continue independent mobile work. Do not claim completion from screenshots or
unit tests alone. Never weaken a backend safeguard to finish an app flow.
