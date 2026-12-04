# SellerOS web + mobile refresh — 3 December 2026

## Scope and outcome

Implemented locally in `web/` and `mobile/`. The user explicitly authorized mobile changes after Antigravity credits were exhausted. This pass supersedes the earlier purple presentation direction with neutral light surfaces, orange actions, and a dark revenue card. Saved theme preferences remain supported.

The web overview now presents scoped revenue, payment review, seller approval, distinct order states, historical charts, recent orders and session task activity. Operational pages inherit the shared presentation. Names come from tenant-scoped directories with neutral identifier fallbacks.

Mobile retains its original visual identity with larger secondary text, improved contrast, labeled tabs, an earlier review queue, distinct approval/dispatch/delivery cohorts, short display codes and bounded tenant directories. See `mobile/UI_REFRESH.md` for connected workflows and remaining device checks.

Payment authority remains on the server. Receipt extraction, owner review, matching merchant records, and dispatch approval remain separate operations. No backend payment rules were changed.

## Verification

- Web: backend schema parity, TypeScript, ESLint, 57 UI tests, 9 core tests and production build passed. Final presentation-only adjustments were rebuilt successfully.
- Mobile: TypeScript, ESLint and 29 tests across 8 suites passed. The final duplicate-import warning was corrected and the affected screen linted with zero warnings.
- Expo web export succeeded.
- Chromium browser checks rendered web overview/detail and mobile overview, orders, order detail, payment review, inbox and chat without page exceptions.
- At 390px, the web page had no document-level horizontal overflow; the orders table retains its own horizontal scroll.
- A held prepaid order kept dispatch approval disabled in the web preview. Mobile preview showed the verification-required disabled action.
- Added regression coverage for owner confirmation, ambiguous review retries, unreadable successful response bodies, run tracking, conversation payloads, backend array normalization and distinct status labels.

## Screenshots

- `ui-web-overview.png`
- `ui-web-narrow.png`
- `ui-web-order-detail.png`
- `ui-mobile-overview.png`
- `ui-mobile-orders.png`
- `ui-mobile-order-detail.png`
- `ui-mobile-payment-review.png`
- `ui-mobile-inbox.png`
- `ui-mobile-chat.png`

All captured data is synthetic Preview data. Screenshots demonstrate rendering, not live authenticated mobile acceptance.

## Remaining acceptance

No deployment, commit, push, APK build or installation was performed. Native Android/iPhone acceptance, physical-device photo upload, large system text, full new-copy Urdu translation, and authenticated mobile end-to-end smoke testing remain. Voice and real courier/channel integrations remain unavailable/simulated as labeled.

Existing web build warning: the main JavaScript chunk exceeds Vite's 500kB advisory threshold. Builds succeed; code splitting is a separate optimization.
