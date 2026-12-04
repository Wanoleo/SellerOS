# SellerOS web workspace

Local React/TypeScript/Vite frontend based on the approved Daily Brief visual
direction. Antigravity owns `../mobile/`; this app has its own dependencies.
The backend remains the authority for all permissions, money and state changes.

## Start

In Windows CMD:

```cmd
cd /d D:\SellerOS\web
npm ci
npm run dev
```

Open http://localhost:5173. Use **Explore the design** for the explicitly labeled,
read-only synthetic preview. It is enabled only in the development build. It is
never a fallback when connected requests fail.

The resolved dependency tree is recorded in `web/package-lock.json`. App/Auth
SDK packages are used directly; the unused Firebase Firestore facade and its
vulnerable gRPC chain were removed. The owner's fresh `npm audit --json` result
is saved in `npm-audit.json` and reported zero known vulnerabilities for this tree.
The ESLint 9 support warning is non-failing; no force upgrade was applied.

## Connect the existing backend

Follow `../api/TEAM_QUICKSTART.md`: run `scripts/project.py dev`, seed local
fixtures and start the worker if needed. Run these root/backend commands once,
coordinated with the mobile developer; do not start competing emulators.

This app's development defaults use the local API at `127.0.0.1:8000`, Auth
emulator `127.0.0.1:9199`, project `demo-selleros-local`. The browser origin must
be `http://localhost:5173`, matching the API CORS allowlist. Copy `.env.example`
to `.env.local` only when overrides are needed. Never add provider secrets to Vite
variables: every VITE variable is public browser configuration.

The seeded owner account is `owner@selleros.example.invalid`; the password is
`synthetic-emulator-only-password`. Seller ID is `demo-bakery`. These are public
synthetic emulator credentials, not a production account. Staff account:
`staff@selleros.example.invalid`. Its catalog creation is denied by the server.

Firebase persistence is in memory. Refreshing requires signing in again.
Seller ID is entered explicitly because the API has no membership discovery
endpoint. Every request is still checked against current server membership.
Connected mode shows real opaque customer IDs where profile data is not loaded;
synthetic display names are never substituted for actual customer records.

## Current functionality

- Calm daily dashboard with actual all-period metrics, priorities and paginated
  order reads. No invented trends, charts, unread counts or live integration labels.
- Glass surfaces and hover/focus effects; interactive 7/14-day fulfilled-sales
  chart from daily summaries and an all-period order-stage donut. Daily revenue
  is grouped by order confirmation date in PKT; it is not a bank cash-flow chart.
- Order creation, list and page-scoped search/filtering, detail, evidence graph,
  explicit human dispatch approval, simulated dispatch/delivery and cancellation.
  No optimistic financial changes. Server errors/409 remain visible.
- Conversation history and explicitly simulated incoming text; tracked job status
  and explicit background-task cancellation. No live outgoing messages are sent.
- Private receipt upload/viewing, manual claim entry, deterministic investigation
  jobs and optional queued AI extraction. Upload/extraction alone never verifies.
- Structural CSV preview with an explicit human merchant import confirmation and
  server row/duplicate/error results. Private customer profile creation/editing.
- Inventory reads, owner creation/edit/archive, exact prices and preserved variants.
- Audit history, merchant-record history, owner business policy reads/updates,
  deterministic read-only copilot, local help and English/Urdu navigation with RTL.
- API writes retain retry keys for identical requests after ambiguous failures.
  No offline approval queue. Navigating/signing out removes sensitive view state.

## Checks

```cmd
npm run contracts:check
npm run verify
npm run typecheck
npm run lint
npm run test -- --run
npm run build
npm run test:e2e
```

The authored Playwright script is an additional optional check. Browser acceptance
in this session used the connected browser: owner/staff sign-in, tenant denial,
private receipt/merchant flow, approval, simulated fulfillment and stock checks.
See VERIFICATION.md for exact coverage and limits.

The contract generator uses Python's standard library and never edits the API.
With Node 26, `npm run test:core` exercises money and API semantics without any
npm dependencies. It is a limited fallback, not a substitute for the checks above.

## Next integration work

Real AI providers/sales automation, PCM WAV recording/voice intake, merchant SMS
proposal confirmation, seller reply draft review and authenticated event updates.
Full Urdu copy, broad accessibility checks and mobile/device integration remain
unfinished. The current task list is in HANDOFF.md; production release is separate.

The connected web core is implemented and tested locally; it is not a claim that
the entire roadmap, mobile app or production launch is complete.
