# Compact mobile typography and web sign-in — 3 December 2026

User requested smaller app fonts and a redesigned web login page.

## Changes

- Reduced mobile type tokens and explicit screen/component overrides: body 14→13, captions 13→11, micro labels 12→10, screen hero 22→19, revenue 31→26. Related headings and metrics scale down consistently. Touch target sizes and system font scaling are preserved.
- Replaced the web login's previous layout with a dark editorial panel, subtle geometric background, concise product workflow and focused sign-in panel. White/light and dark theme surfaces use existing theme tokens.
- Added password visibility control, seller-ID guidance, clear field placeholders and responsive phone composition. Existing Firebase authentication, tenant selection, error handling and development-only Preview access are retained.
- Added English/Urdu copy for the new login content and kept document direction switching.

## Validation

- Web verification passed: backend contract parity, TypeScript, ESLint, 57 UI tests and 9 core tests; production build passed.
- Mobile verification passed: TypeScript, ESLint and 29 tests. Expo web export passed.
- Chromium inspection: desktop login, 390px login, Urdu direction, password visibility toggle and compact mobile overview. No page exceptions or document-level horizontal overflow observed.
- Screenshots: `ui-login-desktop.png`, `ui-login-phone.png`, `ui-login-rtl.png`, `ui-mobile-compact-type.png`.

Local changes only. No cloud deployment, credential changes or native-device validation performed.
