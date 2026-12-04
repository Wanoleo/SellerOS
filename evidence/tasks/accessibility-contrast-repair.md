# Accessibility contrast and label repair

## Actual axe violations repair - 04 December 2026, 08:21 PM PKT

User normal-browser run now reaches app/axe: desktopEN overview reports serious
color-contrast15nodes and label-content-name-mismatch1node;3cases not run.
Preserved trace/error-context and inspected actual login/layout/styles. Language
control's visible Urdu text was absent from English accessible name. Layout now
includes visible Urdu/EN in its accessible name; RTL interaction tests now also
assert native-label inclusion, not just an unrelated hardcoded English name.
Darkened light-theme secondary text and orange accent/primary button, retaining
light-on-dark theme treatment; secondary keyboard/chart-detail labels now use
readable semantic text. No WCAG rules disabled, no hidden text/labels to game axe.
These source fixes are NOT proof all15 nodes or other pages now pass.

Axe test now attaches per-node selector/HTML/failureSummary JSON for every failing
page and uses soft assertions to collect all7page findings per case while still
failing.90s total budget covers7scans; initial preview click remains fail-fast10s.
Cases are not skipped. User --max-failures1 can gather allEN-page findings in one
run rather than reveal one page per run. Actual browser/AA rerun still required.

Tool-side browser launch remains unavailable (new isolated diagnostic headless
process closed); no existing browser/server was restarted, no port changed or
permissions bypassed. Offline DOM reconstruction/CSS exploration is diagnostic
only, NOT an axe/browser acceptance pass. No network/provider/credentials/cloud/
commit/push/deploy/reset actions. New source passed web verification if collected
below; never assume missing output passes. Next user normal-terminal command:
npm run test:a11y -- --workers=1 --max-failures=1. Agent can read saved JSON attachments
under web/test-results after user runs, so user need not paste all selector JSON.

Collected result: npm run verify --prefix web EXIT0 after source fixes:81UI/19files+9core, contracts/types/lint/build passed. Bundle~666kB warning. This is NOT an actual axe rerun or AA pass.

## Exact-node accessibility follow-up - 04 December 2026, 08:26 PM PKT

User's latest desktopEN case scans all7pages. Overview contrast count improved
15->3, but1shared label mismatch persists on all7pages;3other cases not run.
Read full application/json axe attachments from trace.zip attachments/ (not its
resources/ and not separate filesystem JSON files). Actual findings:
-Overview: amber pipeline label fg#a37d37 on#f3f4f6 ratio3.44; two inactive
 chart-range buttons fg#b6a6c3 onwhite ratio2.27.
-Orders:3inactive filter tabs fg#8b8e99 onwhite ratio3.26.
-Statements/activity: info banner text fg#777087 on#f4eef9 ratio4.14.
-Shared language button has visible Urdu, accessible name with Urdu in parentheses.

Inspected installed axe4.14.1 label-content-name-mismatch implementation: curateTokens
removes parentheticals BEFORE token comparison. Prior source included the word but
axe discarded it. Changed names to visible-first Urdu — Switch to Urdu and
EN — Switch to English (outside parentheses), strengthened unit assertion to
require native visible prefix. No hidden labels/rule suppression. CSS fixes target
actual pipeline label, inactive chart/filter buttons and info banner text, using
existing semantic foreground tokens; selected filters retain accent treatment and
both theme colors resolve via variables. No state/auth/payment/stock changes.

Web verify pending collection from.local/a11y-targeted-web-verify.log at this note;
actual browser/AA rerun remains REQUIRED. Suggest user run npm run test:a11y --
--workers=1 WITHOUT max-failures1 to gather all4 EN/Urdu desktop/mobile cases in one
batch. Existing per-page diagnostic attachments remain. No tests/rules disabled,
no existing server/browser restart, no port change, install approvals, external
model/credential/cloud/commit/push/deploy/reset actions. Preserve all dirty files.

Collected: final web verify EXIT0 (81UI/19files+9core, contracts/types/lint/build). Actual new axe/browser result still unverified; do not infer a pass from the build.

## Desktop-English pass; Urdu brand/mobile menu repair - 04 December 2026, 08:34 PM PKT

User actual full4-case run:desktopEN PASS all7pages; desktopUR fails only shared
brand label mismatch on7pages; mobileEN/UR time out looking for Open navigation
while actual button is named Toggle navigation.3failed/1passed; no full AA pass.
Read UR JSON attachment directly from trace.zip attachments/:visible brand is
translated فروخت کنندہOS but aria-label says SellerOS کا مرکزی صفحہ. Removed
translation of product-name fragment ONLY, keeping literal SellerOS in both
languages; other Seller noun translations preserved. RTL unit test asserts brand
visible text matches identity. This is a genuine UI label mismatch fix.

Menu button now explicitly says Open navigation/Close navigation according to
state, has aria-controls pointing to workspace-navigation aside, and retains
aria-expanded. Added real Urdu names for both actions in shared dictionary. Added
unit regression for control linkage/open state and clicking Today on the current
route closing drawer. A11y test selects actual aside navigation links excluding
.brand; clicking the home logo on already-home does not trigger the route-effect
close, so testing it was the wrong navigation control. It now asserts drawer closed
before each axe scan and caps menu/link clicks at5seconds (no timeout increase,
no skipped pages/rules, no direct route injection or hidden errors).

New web verify result pending collection below. Actual user-side four-case axe
rerun remains REQUIRED. Earlier desktopEN pass is current evidence of that scoped
run, not a pass after all changes, native/device/live/data/release certification.
No existing process/server/browser restarted, no port/caches/package approval
changed, no secrets/cloud/real sends/commit/push/deploy/reset or subagents.

Collected: web verify EXIT0 after brand/menu fixes (82UI tests/19files+9core, contract/types/lint/build passed). Actual four-case browser axe rerun still pending.

## Inventory final reported accessibility fixes - 04 December 2026, 08:38 PM PKT

Latest user actual four-case run:desktopEN passes7pages; desktopUR onlyInventory
fails3edit-button label mismatches; mobileEN/UR onlyInventory fail1scrollable-region-
focusable each. All4cases execute in19.7seconds, no more90s navigation hangs.
Read exact JSON attachments from all3failed trace.zip files. Product edit buttons
still had hardcoded English aria-label while visible text was translatedترمیم.
Inventory now uses t("Edit") in its product-specific accessible name. The table
wrapper is an explicitly named Inventory region with tabIndex0; keyboard users can
focus and horizontally scroll it even when preview edit buttons are disabled.
Added visible focus outline using theme accent, plus preview interaction regression
for focusability/localized edit names and preserved disabled controls. No rules,
pages or guards skipped; no timeout increases or data/API/auth/payment changes.

Web verify is running from.local/a11y-inventory-web-verify.log; collect actual
exit/result below. User can rerun npm run test:a11y -- --workers=1 in their normal
terminal without reinstall/server restart. Full4-case result remains pending;
DesktopEN prior pass is not global WCAG or release certification. Preserve current
files and user axe dependency/lock updates. No process restart, port change,
secret/cloud/real-send/reset/commit/push/deploy action.

Collected Inventory fix check: npm run verify --prefix web EXIT0,83UI/19files+9core, contracts/types/lint/build pass. Actual final four-case browser axe rerun still REQUIRED; no all-green inference.

## Confirmed user-run accessibility pass - 04 December 2026, 08:40 PM PKT

User normal-terminal command npm run test:a11y -- --workers=1 completed:
4PASSED in18.4s (desktopEN4.2s,desktopUR4.3s,mobileEN4.2s,mobileUR3.9s).
All7configured preview pages percase passed automated WCAG2/2.1A/AA axe-tag,
layout direction, drawer close and horizontal-overflow assertions.28page visits
across EN/Urdu desktop/Pixel7. Axe-core4.14.1 installed and locked. No rules skipped.
This resolves this automated preview acceptance blocker after contrast, labels,
brand, navigation and Inventory keyboard fixes. Source web verify83UI+9core/build
previously passed. No need repeat this suite absent further relevant changes.

Scope: user-supplied successful execution, synthetic PREVIEW pages in light theme;
not connected auth/API/Firestore/worker golden path, manual screen-reader/dark-theme/
real-device or complete WCAG certification. No new deployment/APK/live-model/load/
independent review/submission proof. Existing no-commit/push/deploy/reset/process-
restart/real-credential boundaries unchanged. Preserve current source and lockfiles.
Next priority under deadline: actual connected synthetic golden path, current
submission/demo/video/eligibility evidence and remaining genuine implementation/
policy boundaries. Do not reopen resolved axe dependency or this four-case gate.
