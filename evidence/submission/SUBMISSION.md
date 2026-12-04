# SellerOS submission package

Prepared 4 December 2026. Non-production hackathon prototype; release gates remain open.

- Repository: https://github.com/Wanoleo/SellerOS
- Intended live app, confirmed by owner: https://calcium-petal-480717-v4.web.app
- Demo video: PENDING actual Google Drive share URL from owner. Check signed-out viewing before submitting.
- Local source: D:\SellerOS. Current implementation is mostly untracked and is not present in the initial repository commit.

## Submission description

SellerOS helps small and home-based Pakistani sellers manage commerce conversations,
orders, inventory and payment claims. Its Trust Layer investigates receipt claims
against merchant-provided records and prevents reuse of allocated payments. Gemini
extracts customer/receipt information and explains findings; deterministic code
controls money, payment decisions and order transitions. A prepaid order requires
verified payment and separate human approval before dispatch. English/Urdu interfaces,
audit trails and explicitly labeled synthetic demonstrations support the workflow.

## Evidence available

- Automated preview accessibility: user-run4/4 passed in18.4seconds, English/Urdu,
  desktop/mobile, seven pages each. This is not complete manual WCAG certification.
- Deterministic synthetic evaluation:60/60, zero incorrect verifications; not live Gemini accuracy.
- All six isolated-memory golden/V1-V5 scenarios passed; these do not populate the connected app.
- Recent targeted backend tests, web83UI+9core/build and native48tests/type/lint passed.
- Owner-run canonical verification passed: 724 backend, 83 UI, 9 web core and 48
  native tests, lint/types and directory/git secret scans. See
  `evidence/tasks/live-web-deployment-2026-12-04.md` for the deployment receipt.

## Honest limits to disclose

New signed internal Android APK is available at `.local/artifacts/SellerOS-internal.apk`;
signature verified against the previous artifact, production endpoint bundled.
Phone installation/interaction acceptance still needs confirmation.

Current backend and Hosting deployment are confirmed; independent public checks
match the web build and API health, and the owner confirms connected sign-in and
dashboard. Full connected golden path, current Android device acceptance, live-model
benchmark, independent security/release review, load/recovery and organizer
eligibility acceptance remain unestablished. Owner supplied credit-redemption and
project billing-link screenshots; these do not establish eligible model usage.
WhatsApp public callback/outbox is unwired and off; courier/bank demo actions are
simulated. Exact payment matching remains pending amount-tolerance policy review.
Four fully adaptive agent loops and comprehensive dynamic Urdu/device acceptance
remain incomplete. The PRD source audit is46source-present/4partial, not a release percentage.

## Final owner actions

1. Add the actual viewable Google Drive video link to the submission form.
2. Publish the reviewed source and confirm repository access while signed out.
3. Confirm the existing live app works with the intended synthetic demo account;
   a source push alone does not update Firebase Hosting or Cloud Run.
4. Submit as a non-production prototype with the limits above if organizers permit;
   record submission confirmation and resolve credits/eligibility with the organizers.

Do not run deploy-live-worker.ps1 merely to push code: it also changes Cloud Run,
IAM and a recurring scheduler. No deployment is authorized by this document.
