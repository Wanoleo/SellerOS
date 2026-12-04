# Record the SellerOS demo

The web app is deployed and sign-in/dashboard were confirmed by the owner.
The new internal APK was built and its signature matches the previous APK.
Install `.local/artifacts/SellerOS-internal.apk` as an update, then check sign-in,
orders and one synthetic receipt upload before including mobile footage.

## Five-minute recording sequence

| Time | Show | Narration |
|---|---|---|
| 0:00-0:25 | SellerOS title and connected dashboard | “SellerOS helps small Pakistani sellers manage conversations, orders, inventory and payment claims. Its Trust Layer investigates evidence before dispatch.” |
| 0:25-1:10 | A synthetic customer request, quote and explicit order confirmation | “The agent helps collect the order. Code calculates the price and reserves stock. The customer must confirm before an order is created.” |
| 1:10-2:25 | Two synthetic orders sharing a receipt; Activity/Jobs and evidence graph | “A payment screenshot is a claim, not proof. These claims reuse evidence. SellerOS holds the orders and explains the conflict against the merchant’s own records.” |
| 2:25-3:25 | Normal merchant-record confirmation/evidence-review flow and actual result | “New merchant evidence triggers another investigation. Payment becomes verified only when deterministic matching and allocation checks succeed.” |
| 3:25-4:10 | A blocked unverified dispatch, then human approval for an eligible order and packing | “Verified payment and human dispatch approval are separate requirements. Here the service blocks an unsafe dispatch. The seller reviews the cleared order before approving it.” |
| 4:10-4:45 | Reports, Urdu/RTL and the installed current Android app if its checks passed | “The same workspace provides code-computed business summaries and an English/Urdu interface on web and Android.” |
| 4:45-5:00 | Closing screen with the live app/repository links | “This hackathon prototype uses synthetic demo data. Channel and courier demonstrations are simulations. Our sixty-case result measures deterministic payment rules, not live AI extraction accuracy.” |

Use `docs/DEMO_SCRIPT.md` and the connected synthetic workbench in Settings for
setup. Rehearse the real connected flow before recording. Wait for actual worker
results; a successful empty worker execution does not establish Gemini extraction.
If a step fails, resolve it or disclose the limitation rather than presenting a
preview as a connected result. Show simulated courier progression only if enabled
for the demo workspace; otherwise finish that segment at approval/packing.

## Capture and delivery

Record landscape with readable text and clear narration. Sign in before capture;
keep passwords, tokens, private customer records and unrelated browser tabs out of
the frame. Use synthetic customers/receipts only. Include actual mobile footage
only after the updated APK works on the phone.

Save the actual recording as `SellerOS-Demo.mp4`, upload to the intended Google
Drive account, set the intended judges' viewing access, and test the link signed
out. Send the actual viewable link for the submission. No recording/upload is
implied by this document.

After the recording and testing are finished, pause the recurring worker from a
normal signed-in terminal:

```text
gcloud scheduler jobs pause selleros-worker-tick --location=asia-south1 --project=calcium-petal-480717-v4
```

Preserve the build ID, Android receipt and credit-redemption/billing screenshots
with the submission evidence. Confirm the repository contains the reviewed current
source and is accessible to judges; deployment does not itself publish GitHub code.
