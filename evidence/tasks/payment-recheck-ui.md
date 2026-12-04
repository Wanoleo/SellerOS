# Persistent payment recheck and findings

Hosted screenshots showed a confirmed one-row merchant import and a unique
receipt claim still UNVERIFIED/HELD. The screenshot does not identify which
reference was imported or why the investigation held the order. Do not infer
a matching record or clear a hold from this evidence alone.

Audit: CSV import does schedule reinvestigation for matching held claims when
new rows are inserted. The web Payments screen only links to orders. The only
explicit recheck button previously belonged to local ClaimIntake state and was
lost on navigation, and was never available for AI-extracted claims.

Added PaymentRecheck to order details for claim references returned by the
tenant-scoped server graph. Each claim is loaded from the existing API, and
claims belonging to another order or evidence version are hidden. A fresh
claim version is fetched before enqueueing the existing reinvestigation endpoint.
The server still owns eligibility, concurrency, matching and allocation decisions.
The panel shows claimed amount/timestamp, extraction advisory hold and latest
server investigation explanation. It never treats a retry as approval or removes
an extraction hold. Preview mode makes no backend requests. Refresh the order
after worker completion to see its updated state.

Validation: frontend regression tests exercise recheck after navigation, current
version submission, rejection of changed evidence, exclusion of linked foreign
orders, preview mode, and display of investigation/extraction review information.
Full web verification includes contracts, types, lint, tests and production build.
No backend or mobile changes. No cloud credentials used or deployment performed.
