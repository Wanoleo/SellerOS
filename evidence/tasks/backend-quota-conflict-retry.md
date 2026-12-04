# Quota counter conflict retry — 3 December 2026 PKT

## Observed issue

The user signed into the deployed dashboard, but charts displayed `Quota
temporarily unavailable`. This exact message is emitted by `ApiLimits.consume`
when the durable quota repository raises `transaction_conflict`. Actual quota
exhaustion uses `rate_limited` / HTTP 429 instead. Cloud credit exhaustion was not
established by this error.

## Change

Retry only explicitly conflicting quota-reservation transactions, at most three
attempts with short exponential delays and jitter. Each attempt rereads membership
and both counter budgets inside a new repository transaction. Only an aborted
reservation is retried; business operations have not run. Exhaustion still returns
503; quota exhaustion, membership errors and unrelated database errors are not
retried or bypassed. No quotas were increased or disabled.

## Verification

- New unit tests initially reproduced the immediate conflict failure and missing
  bounded retries (two failures before the implementation change).
- `project.py verify` passed: Ruff, formatting, strict mypy, all 435 backend tests,
  offline checks and Gitleaks source/history scans.
- Targeted Firebase emulator suite: three tests passed, including six concurrent
  requests racing to create initially absent quota counters. All six reservations
  succeeded and the committed tenant count was exactly six. Existing shared
  user/tenant limits, restart and isolation coverage passed.
- Unit checks prove exactly-once counting after retry, three-attempt exhaustion,
  unchanged 429 enforcement and no retries for unrelated database errors.

## Deployment boundary

Local fix only. The currently deployed image predates this change. A new container
build and service revision, followed by authenticated live dashboard verification,
are required. No commit, push or cloud deployment was performed by the assistant.
