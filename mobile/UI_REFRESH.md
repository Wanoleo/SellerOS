# Web and mobile UI refresh — 3 December 2026

The mobile source remains an Expo React Native application for Android/iOS, with a web preview. This change does not generate or install an APK.

## Presentation

- Retained the dark financial card and light mobile surfaces; improved secondary text contrast and minimum label sizes.
- Moved the priority order above analytics. Revenue is explicitly scoped; approval, approved dispatch, dispatched and delivered have separate cohorts and filters.
- All four bottom navigation items show labels. Existing safe-area and keyboard layouts remain in place.
- Short order codes are display-only: API calls retain full identifiers.
- Customer/product directories are bounded to 100 records and cached per seller. Missing names use neutral identifiers, never preview identities.
- Loaded-page search/filter scope is visible. Web keyboard focus and reduced-motion styles are provided.

## Connected workflows

- New simulated conversation creation for an existing customer; latest simulated sales reply and recorded-order link in chat.
- Session task tracking from accepted runs, readable task names/statuses/reasons, refresh, foreground-only polling, and result cache refresh.
- Original private receipt retrieval on the payment review screen; technical relationships collapse behind an explicit control.
- Real image selection/upload and background extraction in API mode. The old placeholder image path is confined to synthetic Preview behavior.
- Visible owner review for a current flagged model claim. Reference, integer PKR amount, timezone-qualified timestamp, reason and explicit confirmation are required. Review creates a new claim; merchant matching and dispatch approval remain separate.
- Ambiguous review/message/upload retries retain original payloads and idempotency keys. A successful response with unreadable JSON does not prematurely discard the key.
- Claims and merchant import history normalize the backend's array responses to the mobile screen paging shape.

## Run locally

From the repository root:

```powershell
npm.cmd --prefix mobile run verify
cd mobile
npx.cmd expo start --web
```

Use Preview for synthetic design review. API mode still requires the configured Firebase project, authenticated membership, seller ID, API origin and reachable backend. Emulator defaults are not production credentials.

## Limits

The web export and browser preview are checked separately from an installed native build. Android/iOS device behavior, native photo selection, large system text, and physical keyboard/safe-area behavior still need device acceptance. Voice intake remains unavailable in this UI. Courier and channel actions remain simulated. Newly added explanatory copy is English; this is not a complete Urdu translation pass.
