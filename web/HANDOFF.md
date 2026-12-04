# Web workstream checkpoint — 2 December 2026 (PKT)

The connected web core is implemented in web/. This is a local integration
candidate, not a claim that all SellerOS roadmap features are complete.
No mobile files, backend implementation, Git branch/HEAD, task status or
normative specifications were changed. No commit, push or deployment was made.

## Implemented

- Approved Daily Brief direction; responsive horizontal navigation and mobile menu.
- Firebase in-memory login, seller-scoped bearer requests, request-ID errors,
  explicit development-only synthetic preview, sign-out/session data clearing.
- Dashboard, paginated orders/search, human-confirmed catalog-priced order creation.
- Private receipt raw upload and authenticated normalized-image viewing; manual
  receipt fields create untrusted claims; optional AI extraction remains queued
  until an actual handler is configured. Deterministic investigation uses the
  existing backend/worker and merchant allocation rules.
- Local structural CSV preview, explicit merchant confirmation, import summaries.
- Explicit human dispatch approval, simulated dispatch/delivery and cancellation.
- Customer profiles; inventory create/edit/archive with integer prices and versions.
- Conversation history, explicitly simulated incoming text, background task tracking
  and cancellation; owner policy editing; audit and deterministic read-only copilot.
- 60 generated schema types; English/Urdu navigation and RTL layout support.

## Verified

`npm run verify` passed: strict TypeScript, ESLint, 36 Vitest unit/component tests,
6 dependency-free client/money tests, backend schema parity and production build.
The user's refreshed npm audit report contains zero known vulnerabilities. All
four initial findings disappeared after replacing the unused Firebase facade
with the App/Auth modules, removing 72 packages. No forced downgrade was used.
The authored web source secret scan found zero leaks.

Connected browser checks against real Firebase emulators passed: owner/staff login,
owner product creation/edit, staff creation denial, unrelated-seller denial,
customer creation, owner policy save, simulated incoming message and task cancel.
A full prepaid flow passed: order -> private receipt -> manual claim -> merchant
CSV -> deterministic worker -> VERIFIED -> human approval -> simulated dispatch
-> DELIVERED. Stock went from 3 to 2 with zero reservation remaining.
Desktop and 360px preview/Urdu RTL were inspected; horizontal page overflow was
fixed. Read VERIFICATION.md for provenance, concrete identifiers and limitations.

## Next work, in order

1. Finish complete Urdu copy and accessibility/keyboard/screen-reader review;
   make opaque-ID-heavy connected screens friendlier using authorized profile reads.
2. Complete seller reply draft review, merchant SMS proposal confirmation,
   typed PCM WAV intake/recording, authenticated SSE and richer job navigation.
3. Implement real Gemini gateway/adapters with provider timeouts/retries, durable
   tenant token budgets, prompt isolation, typed extraction and actual evaluations.
   No live Gemini calls were made; do not describe deterministic fixtures as AI.
4. Coordinate membership/role/business discovery and server filters with mobile.
   Current clients enter seller ID; server membership remains authoritative.
5. Test the mobile app on an Android device, then review the complete release
   scope and staging/production gates. Mobile handoff results are not independently
   certified by the web workstream.

## Resume commands

From D:\SellerOS\web: `npm run verify`, then `npm run dev`.
From the repository root, use api/TEAM_QUICKSTART.md for one shared emulator/API
stack, seed and worker. Do not start duplicate emulator services.
The frontend uses localhost:5173 to match API CORS. Sessions are memory-only;
refreshing signs out. Do not place Gemini keys in public VITE variables.

Shared mobile work: read mobile/INTEGRATION_NOTES.md without editing mobile/.
Tests used synthetic data only; no real customer/bank/courier/channel operation.

## Visual upgrade after owner feedback

Replaced the flat presentation with frosted translucent panels, mesh background,
gradient accents, hover/focus elevation, stronger metrics, glass dialogs and table
row feedback. Added interactive 7/14-day sales history and order-stage donut.
Connected series uses the actual daily summary API; chart revenue is grouped by
order confirmation date in PKT, not payment-received date. Preview history is
derived from its fulfilled fixture orders and agrees with the preview total.
No fabricated growth percentages or simulated fallback for connected failures.

Browser verified date-range switching, keyboard value inspection, stage selection,
360px EN/Urdu RTL with no page overflow and desktop composition. Reduced motion
and opaque fallback styles are included. Screenshots are in web/evidence/.
Changes remain web-only; no mobile or backend files/dependencies were changed.

## Current reference-led layout (supersedes glass revision)

The latest owner reference is a compact white CRM dashboard. The active layout
now uses reference.css, pages/reference-today.tsx and components/reference-charts.tsx.
It includes a slim left navigation, search/account top bar, four compact metrics,
three chart columns (pie, order volume, revenue) and orders/tasks below. Purple,
pink, cyan and yellow accents follow the supplied reference; hover and reduced
motion behavior remain. glass.css is no longer imported.

Both history charts share one set of daily summary requests and range/date state.
Header search navigates to the existing paginated order list; search applies to
the loaded page, as stated on that screen. Existing tenant and payment safeguards
remain. No backend, mobile or dependency edits were needed for this revision.

Visual browser acceptance for this latest revision is pending: the browser tool
connection was unavailable. Earlier screenshots depict the superseded layout.

Later full-width/theme update: theme.css removes the outer frame at all sizes
and supplies dark styles. ThemeToggle is available in the workspace header and
on login; selleros-theme in localStorage persists the selection. Initial theme
is applied before rendering. Browser access recovered and desktop themes,
reload persistence, orders and mobile dashboard/navigation were checked.
See VERIFICATION.md for the current evidence and remaining acceptance scope.

## Readability and first-visit hierarchy

clarity.css now provides larger navigation, table and chart text, and compact
chart canvases. The dashboard leads with a "Needs your attention" panel using
actual pending-payment/approval counts and existing review routes. Each history
chart adds dated axis labels and a range total derived from its loaded data.
Bank records replaces Merchant records in the sidebar/page title, with simpler
seller-facing instructions. Glass effects, themes and full-width sizing remain.
