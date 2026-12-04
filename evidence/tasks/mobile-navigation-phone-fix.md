# Android navigation and daily brief correction - 4 December 2026

Owner supplied a real-device screenshot showing the selected Overview label
wrapping inside the shared dock. Owner also observed the same issue on Orders
and Profile and asked about the daily brief panel.

- Shared four-tab navigation now reserves normal layout space instead of being
  absolutely positioned over the page. Bottom safe-area padding is retained.
- All tab items use equal available widths with smaller horizontal padding;
  labels stay on one line and can shrink modestly. Full accessibility labels
  remain available, and English/Urdu tab order is retained.
- Removed obsolete oversized overlay clearance from tab lists/scroll content.
- Daily brief is a compact styled card with an explicit Load summary button,
  disabled/loading states, readable report and existing Read aloud action.
  Summary requests and financial behavior are unchanged. Urdu labels included.

Validation: mobile typecheck, lint and 48 tests passed after the final source
change. Signed Android rebuild completed successfully (2 minutes), original signing
certificate verified. New APK SHA256:
`f445b5f6797a9c7a094c3d011f3deb50bc633603f7479223c02678c6572f6fba`.
Fresh phone visual acceptance pending;
no claim that automated component tests measure native text geometry.
