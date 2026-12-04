# SellerOS demonstration guide

Five-minute presentation and fallback guide, not evidence that staging, model
accuracy, devices or submission passed. Use synthetic data and identify whether
the visible environment is preview, a connected API, or a backend fixture run.

| Time | Show and explain |
|---|---|
| 0:00-0:30 | Repeated chats, reused receipts and stock mistakes. Explain merchant-record investigation. |
| 0:30-1:15 | Synthetic quote, explicit confirmation and reserved inventory. Label preview clearly. |
| 1:15-2:15 | Duplicate claims, hold reasons, merchant evidence and graph. A screenshot alone is insufficient. |
| 2:15-3:15 | Synthetic curveball evidence through reviewed claim/record flow; one eligible allocation, no mark-paid bypass. |
| 3:15-4:00 | Separate seller dispatch approval, packing and simulated courier/timestamps. Unverified dispatch must fail. |
| 4:00-4:40 | Code-computed reports and citations. Voice/TTS only on a validated device. Queued AI advisory panels exist; do not claim live accuracy without measured results. |
| 4:40-5:00 | Measured synthetic results and explicit limits; identify simulation and outstanding release work. |

## Local backend fallback

```powershell
.\.venv\Scripts\python.exe scripts/project.py e2e-golden
.\.venv\Scripts\python.exe scripts/project.py eval
```

Golden uses a fresh memory fixture twice. It directly supplies synthetic fields,
does not execute sales/vision models and does not seed/reset Firestore or the UI.
Evaluation scope appears in `evidence/EVAL_RESULTS.md`. Writing this guide does
not create a recording or prove the full connected golden path.

## Curveball menu

- Same reference/image on two orders: held until uniquely supported.
- Unique sender evidence: eligibility, allocation conservation and audit.
- Amount mismatch: no verification or allocation.
- Missing merchant record: unverified, then confirmed import and reinvestigation.
- Suspicious metadata/receipt or low confidence: advisory review, never proof.
- Prompt injection in customer content: no tenant/tool/status/approval authority.

Run `.\.venv\Scripts\python.exe scripts/seed_demo.py --scenario all` for
isolated golden and V1-V5 backend fixtures (or select `--scenario v1`, etc.).
All six were observed passing. V1-V5 run real job/claim/reconciliation handlers
with recorded typed receipt observations, not real Gemini vision. V1 settles
receipt jobs sequentially; it is not simultaneous-load evidence. V5 tests recorded
instruction flags and malicious chat/model JSON; no live image-injection claim.
Each invocation creates fresh owned memory, leaves existing application data alone
and does not populate the UI/Firestore. `scripts/reset_demo.py` is a fresh-fixture
entry point and was NOT executed under the user's no-reset instruction.

The connected UI scenario launcher starts synthetic chats, not payment fixtures.
A complete connected V1-V5 browser/reset rehearsal remains unverified. A human must rehearse the actual connected scenario, save a
backup video, verify the current APK/network fallback and confirm release,
credits and submission requirements. See `evidence/handoff/CURRENT_WORK.md`.

## Connected workbench added in the deadline batch

Web/native Settings now have an explicitly authorized additive connected synthetic
setup. It creates synthetic product/merchant/profile/chat records and quote jobs;
wait for the configured worker, inspect the actual quote, explicitly confirm each
customer order, then submit shared Ali/Sara and distinct Bilal PNGs through normal
private intake. Observe actual failures or results in Activity/Jobs. Order links
lead to normal human evidence review and approval/simulated dispatch. V4 has an
explicit late merchant-record import. No setup or upload automatically counts as
payment verification, approval or acceptance. Receipt separation was tested without
weakening the duplicate heuristic. Do not reset existing data or ship/contact the
fictional customers. Complete connected browser/live rehearsal has NOT passed.
See FINAL_LOCAL_RUN.md and the latest task evidence for conditions and commands.
