# SellerOS web verification — 2 December 2026 (PKT)

Local Windows verification of the web integration candidate. Node 26.7.0,
npm 11.19.0, React 19.3.1, Vite 7.3.8, TypeScript 5.9.3.

## Automated code checks

`npm run verify` completed successfully after the final source changes:

| Check | Result |
|---|---|
| OpenAPI schema snapshot parity | 60 generated types match api/openapi.json |
| Strict TypeScript | Pass |
| ESLint | Pass |
| Vitest | 5 suites, 31 tests passed |
| Native Node client/money tests | 6 tests passed |
| Production build | Pass; 1,688 modules transformed |
| Gitleaks 8.24.3 authored-source scan | 61 selected web files, zero leaks |

Tests cover safe integer money, invalid CSV structure/limits, explicit merchant
confirmation, bearer tenant scope, exact ambiguous retry payloads/keys, 409
behavior, raw image requests, cross-session resource isolation, late request
responses, no preview fallback on connected failure, held-action UI and Urdu RTL.
Tests do not call live AI or process real customer records.

## Dependency audit

The session could not reach the npm registry audit endpoint. The owner ran
`npm audit --json > npm-audit.json` in their terminal after the dependency fix.
The refreshed report lists zero vulnerabilities at every severity.

The initial four high entries were the Firebase facade, Firestore/compat and its
old grpc-js chain. The web app uses only Auth: direct App/Auth SDK dependencies
removed the unused Firestore dependency tree and 72 installed packages. No audit
rule was disabled and no `npm audit fix --force` was used. Reference advisory:
https://github.com/advisories/GHSA-m9gg-hp2v-232j

Reviewed package-lock.json SHA-256:
`722832ce0264f9ab77e6263ce90aea26d9788bfe306618149a0f2610abe48de5`

ESLint 9's support warning is non-failing. Install-script warnings were not
globally bypassed; the installed optional esbuild binary built successfully.

## Connected browser acceptance

Used the supported browser controls against local Vite and the actual Auth,
Firestore and Storage emulators started by scripts/project.py dev. No browser
request was replaced with a fake API response in these connected checks.

- Synthetic owner and staff signed in through Firebase Auth.
- Owner created `Synthetic browser smoke product`, price Rs 129.99, stock 3.
- Staff attempted catalog creation and received the server's permission denial.
- A staff session with an unrelated seller ID received no seller records or
  previous-tenant data; safe server errors appeared instead of synthetic fallback.
- Conversation history loaded from the backend.
- Owner edited the synthetic product cost using its current version, created a
  synthetic customer, and saved the current business policy.
- A simulated customer text appeared in history and created a queued sales task.
  Human task cancellation returned `cancelled`. No outgoing channel was contacted.

### Full prepaid workflow

Order `4187a872f8dd4e7fac193836e1db3c3f`, synthetic product
`fe7b9414b6e54a6e888bfe3d029782d6`, total 12,999 paisa:

1. The web form created the order through the API; approval stayed disabled.
2. Uploaded e2e/fixtures/synthetic-receipt.png as raw authenticated image bytes.
3. Viewed its normalized content through the private API, using a local blob URL.
4. Explicitly recorded untrusted receipt fields. This action did not verify it.
5. Previewed and confirmed e2e/fixtures/synthetic-merchant.csv; server returned
   one imported row, zero duplicates and zero rejected rows.
6. Ran one configured deterministic worker tick: three jobs processed, no orders
   expired. No Gemini/OCR/ASR provider was invoked.
7. The refreshed order showed VERIFIED and READY_FOR_APPROVAL, version 3.
8. Confirmed the human approval dialog: APPROVED, version 4. It did not dispatch.
9. Separately confirmed simulated dispatch, then simulated delivery: DELIVERED,
   version 6. The graph showed the merchant allocation and human approval.
10. Inventory showed available stock 2 and reserved stock 0, conserving one sale.

### Responsive checks

Inspected the desktop dashboard, 360px menu, held-order details and Urdu RTL.
Fixed header crowding and an absolutely positioned table accessibility label
escaping the scroll container. Final sampled viewport had clientWidth 345 and
scrollWidth 345 (360px viewport including its native scrollbar).
Full-screen-reader/WCAG acceptance and complete Urdu translations remain pending.

## Scope limits

Browser checks were performed through the connected browser; the optional authored
Playwright CLI suite was not executed. A clean-machine npm ci, Node 24 LTS run,
remote CI, production-hosting test and full accessibility audit were not executed.
Backend source was unchanged; its previous test evidence is separate from this
web result. Real AI/provider behavior, voice recording, seller draft sending,
SMS proposal confirmation, SSE and mobile device acceptance remain unfinished.
No commit, push, deployment, real payment or real-user operation occurred.

## Later glass dashboard revision

The owner's visual feedback authorized glassmorphism, richer hover states and
graphs. Added web/src/glass.css, dashboard-charts.tsx and analytics.ts. Backend,
mobile source and npm dependency versions remain unchanged.

The revised `npm run verify` passed strict typecheck, lint, **7 suites / 36 Vitest
tests**, 6 native client tests, schema parity and a production build (1,691 modules).
New tests check PKT date boundaries, fixture revenue consistency, actual dated API
requests and absence of fictional chart fallback after a connected error.

Browser inspection verified 7/14-day range switching, keyboard inspection
(1 December -> Rs 10,000 in the synthetic fixture), donut stage selection, desktop
layout and 360px EN/Urdu RTL (clientWidth and scrollWidth both 345). Motion-reduction
and opaque fallback CSS are included; this is not a full accessibility certification.
Screenshots: evidence/glass-dashboard-desktop.jpg and glass-dashboard-mobile.jpg.
These are actual browser screenshots with synthetic preview data.

## Current CRM reference revision

Replaced the active glass styling with the owner's compact white/purple CRM
reference. Added a sidebar/top bar, four metric cards, pie/bar/area charts and
orders/tasks panels. Both history charts share daily API requests. Added coverage
for shared chart ranges/request counts and header search, while retaining the
preview, guarded dispatch and connected chart failure checks.

The latest browser connection returned `Transport closed`, including on reset.
This revision has not received visual desktop/mobile/RTL acceptance and has no
fresh screenshot. Earlier browser evidence belongs to the previous design.

`npm run verify` passed: backend OpenAPI schema parity, strict TypeScript,
ESLint, 38 Vitest tests across 7 suites, 6 native client tests and Vite production
build. Backend/emulator tests were not rerun for this web-only change.

## Full-width and dark mode

Removed the centered max-width frame and outer margins at every breakpoint.
Added a light/dark toggle in the header and login page, saved in localStorage;
the system preference is used when no valid saved theme exists. Dark styles
cover navigation, charts, forms, tables, dialogs and semantic status badges.

Browser access recovered. Verified both themes on desktop, persistence after
reload, full-width shell bounds (left 0, width 1265 at clientWidth 1265), dark
orders page and 360px mobile dashboard/navigation. Mobile clientWidth and
scrollWidth were both 345, with the native scrollbar occupying 15px. Reset the
viewport override afterwards. This supersedes the earlier browser blocker for
these reviewed screens; full accessibility/device acceptance remains pending.

The code verification passed 38 Vitest tests, 6 native client tests, schema
parity, TypeScript, lint and production build. A final CSS background correction
was checked in the browser and rebuilt afterwards.

## Glass finish on the full-width layout

Added effects.css after theme.css: translucent blur surfaces, gradient lighting,
reflective inset edges, rounded panels and small pointer-only hover lifts.
Includes opaque fallback, reduced transparency and reduced motion styles.
Reviewed the dashboard visually in light and dark themes. Browser computed panel
blur is 18px/saturate(1.35); desktop clientWidth and scrollWidth both 1265.
This change is CSS/import-only; no new runtime dependency or backend changes.

## First-visit design refinement

Added larger typography, a priority payment/approval panel, clearer bank-record
wording, stronger brand treatment, compact charts, date ticks and range totals.
All displayed counts/totals are derived from the existing metrics/history data.
Verified desktop in both themes, 360px mobile (clientWidth/scrollWidth 345), and
the priority approval shortcut, which opened only the eligible preview order.
The viewport override was reset. Full verify passed 38 Vitest tests, 6 native
client tests, schema parity, TypeScript, ESLint and production build. No backend
or mobile source/dependency changes were required.
