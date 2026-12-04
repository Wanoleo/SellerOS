# Owner review of a flagged receipt extraction

The order page displays the current claim's amount, timestamp, extraction review
flag and server investigation findings. For a held claim produced by the model
with advisory_hold=true, the owner can open the original private normalized
receipt and confirm or correct reference, amount, timestamp and sender last four.
A reason and explicit checkbox confirmation are required. Reasons should describe
the review without passwords, account numbers or other unnecessary personal data.

`POST /sellers/{sid}/claims/{cid}/review` requires Firebase authentication, current
owner membership and an Idempotency-Key. Request fields:

- expected_version (claim), expected_order_version (order), both strict integers.
- reference, amount_paisa (integer), timestamp (ISO with explicit timezone), optional sender_last4.
- reason (nonblank, at most 1000 characters), confirmed (strict boolean true).

No status, hold, evidence ID, reviewer ID or confidence can be supplied. Server
loads the original receipt and verifies its ready, tenant-scoped object binding.
Worker execution contexts cannot call this human method. Staff cannot attest.
Only a current flagged model claim on a held, unallocated prepaid order is eligible.
Rejected, superseded, allocated and closed cases require separate resolution.

The operation creates a NEW claim with reviewed_from and reviewed_by provenance,
sender_source=human, a new evidence version, and the same receipt binding. It does
not edit the original flagged claim. It stores a kind=override approval with the
reason and a payment.claim_reviewed audit event, and queues the ordinary matching
job within the same transaction when the production scheduler is configured.
Queue failure rolls back the new claim, approval and order changes together.
Retrying the exact request returns its original result; stale or concurrent
reviews cannot introduce another current attestation.

The new claim has no model advisory flag because it represents a human's separate
attestation. It is never VERIFIED by that action. The ordinary reconciler and its
independent service guards still enforce merchant matching, amounts, time bounds,
duplicate evidence/reference handling and committed allocation. Dispatch requires
a separate current kind=dispatch approval. The review approval cannot satisfy it.
No live courier or message integration is enabled by review.

The UI locks an ambiguous submission and offers an exact retry. It refreshes the
order and graph after recording review; refresh again after the scheduled worker
to see matching results. The owner must type the reference because only its keyed
fingerprint is persisted from extraction. The interface does not reconstruct it.

Deploy both API/worker and web with a NEW build:

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\deploy-live-worker.ps1 -DeployWeb
```

No new indexes or secrets are required. Mobile is untouched. Existing claims
decode with absent review fields defaulting to null. Once reviewed claims exist,
use a compatible image for rollback: older images that reject unknown claim
fields cannot read those records. Do not roll back to a pre-review image after
creating review data without a reviewed compatibility plan.

Hosted acceptance: review the existing synthetic B002 claim using reference
SYNTHLIVE20261203B002, Rs 1500.00, timestamp 2026-12-03T14:45:00+05:00, sender 1234,
and a truthful review reason. Confirm the matching merchant import is present.
After recording review, wait for the worker then refresh. If independent matching
guards pass, expect VERIFIED / READY_FOR_APPROVAL. Approve dispatch separately.
Production simulated dispatch remains disabled by DEMO_ENABLED=false.
