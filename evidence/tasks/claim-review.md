# Audited owner attestation for flagged extraction

User explicitly authorized implementing the human-review workflow. The held
synthetic claim had a matching merchant row but retained the extraction advisory
flag. Existing reconsideration merely reran the same guards and could not resolve it.

DECISION: preserve the flagged extraction and create a separate owner-attested
claim with explicit corrected fields, provenance and reason, retaining all ledger
guards. No endpoint directly marks a payment verified or clears the original flag.
Use existing create-only kind=override approvals for the attestation; these never
satisfy dispatch guards. Require current owner role in the mutation transaction,
strict human confirmation, matching claim/order versions and current stored receipt.
Only unallocated held flagged model claims are eligible. Existing human-reviewed
claims and shipped/rejected/allocated cases cannot use this narrow review path.

Changes: PaymentClaim optional reviewed_from/reviewed_by fields; service review
operation; strict authenticated HTTP route; regenerated OpenAPI/TypeScript types;
order-page original-receipt viewer and confirm/correct form. No external dependencies.
Original data stays available and stale jobs cannot reconcile superseded evidence.
Queue scheduling and owner approval are atomic with the claim/order mutation.
Reference is keyed before storage; approval reason is not put into logs/model prompts.

Regression coverage: reason/versions, staff/tenant/worker denial, strict HTTP schema,
explicit confirmation, idempotent replay, concurrent review, queue rollback,
duplicate evidence, amount/time mismatch, missing merchant rows, provenance codec,
and the full deterministic verified/approved/simulated-dispatch sequence. Frontend
tests cover exact versioned payload, mandatory confirmation, uncertain exact retry
and preview denial. Emulator parity covers memory/Firestore and restart persistence.

Validation results recorded below after final gates. Cloud deployment and hosted
review remain pending operator execution. Mobile untouched; no git commit/push.
Compatibility limitation: old images reject new claim fields; use a review-capable
image for rollback after review records exist (api/CLAIM_REVIEW.md).

Passed: 496 backend unit tests, lint/format, mypy (148 source files), offline
security and secret scans; web contracts/types/lint/build, 55 UI and 9 core tests;
new 2-case memory/Firestore integration. Full emulator integration regression:
82 passed. No paid provider calls or real cloud mutations in validation.

Hosted operator follow-up: screenshots showed review successfully recorded as a
new claim (order version 4), then operator reported VERIFIED / READY_FOR_APPROVAL
and confirmed separate dispatch approval. This closes that synthetic manual smoke
path; it does not certify simulated dispatch, all negative cases or the full MVP.
