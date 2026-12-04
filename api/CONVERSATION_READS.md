# Conversation history and job polling

The frontend now has these authenticated read routes:

| Route under /sellers/{sid} | Response |
|---|---|
| GET /conversations | items plus next_cursor; each item labels channel/simulated |
| GET /conversations/{cid} | stored customer context and conversation version |
| GET /conversations/{cid}/messages | items in increasing sequence, plus next_cursor |
| GET /jobs/{job_id} | public job lifecycle metadata for an accepted run_id |

All require Firebase bearer authentication and current owner/staff membership.
Objects outside the selected tenant return 404. Reads work for previously stored
simulated conversations even when new simulated intake is disabled; each
conversation still explicitly reports simulated=true. No real channel is implied.

Conversation and message pages accept limit (1–100, default 50) and an optional
opaque cursor. Conversations sort by document ID, not recent activity. A message
cursor is a prior message ID from that exact conversation; the backend resolves
its immutable sequence and fetches later messages in sequence order. It never
scans all history or accepts a client-selected query field/customer/tenant.
Missing or foreign conversation cursors return 422. If a retained cursor message
has been removed in a future retention workflow, restart pagination from the first
page. An exactly full last page may produce a cursor followed by an empty page.

The server checks parent membership/existence and sequence consistency in the
same transaction as the history query. Corrupt ordering/context fails safely with
503 instead of returning a different customer's history. Pagination is over live
immutable messages, not a frozen export. Newly appended messages appear on later
pages; each message has its original run_id. Render text as plain text, never HTML
or executable instructions. AI replies, attachments and read receipts remain absent.

Job polling uses the run_id returned from text intake, reconsideration or claim
re-investigation as job_id. Public fields are run_id, kind, status, accepted_at,
deadline, finished_at, attempts, error_code and result_ref. Status is one of
queued/running/waiting_human/succeeded/failed/cancelled. Error codes are validated
safe domain codes, not exception text. Lease tokens/owners, requester identity,
target payload and customer text are never included. result_ref is an opaque
record ID, not an authenticated URL or a payment verification decision.

Poll the selected active run, respect read quotas and back off using Retry-After
on 429. GET never starts work, changes job state, renews leases or cancels jobs.
A passed deadline is metadata until the existing worker lifecycle settles it.
Successful processing alone does not establish payment verification: use canonical
order/payment state and the existing dispatch approval flow. Missing AI handlers,
worker transport and sales-message resumption remain documented limitations.

The typed OpenAPI snapshot now has these additive routes/responses. No existing
write contract changed. The frontend teammate should regenerate their API client
from api/openapi.json before connecting the conversation and job status pages.
