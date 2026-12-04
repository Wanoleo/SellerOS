# Customer text ingestion and AI handoff

POST /sellers/{sid}/conversations/{cid}/messages is the planned intake route.
It requires Firebase bearer authentication, current owner/staff membership and an
Idempotency-Key. Body:

```json
{"type": "text", "text": "Mujhe do boxes chahiye", "client_message_id": "client-one"}
```

Response: 202 with {"run_id": "opaque-job-id"}. Text is valid UTF-8, nonblank,
at most 4000 characters and 16000 bytes. English, Urdu and Roman Urdu are accepted
without interpretation. Image/voice and unvalidated evidence references are not
accepted yet. Unknown fields, including role, status, tool and seller identity,
are rejected. The server always records role=customer and selects sales_message;
customer text never selects a job kind, tool, system prompt or state change.

This implementation supports labeled simulated conversations only and requires
DEMO_ENABLED=true. There is no real WhatsApp/Instagram integration. The internal
open_simulated_conversation method opens a synthetic customer context; clients
cannot create a conversation for an arbitrary customer via this endpoint. Local
seeding now creates demo-conversation and returns conversation_id. Frontend must
show the simulation label required by the project specification.

Transaction: recheck membership, load conversation, deduplicate the client message,
reserve shared tenant queue capacity, stage immutable message and reference,
advance conversation version, append safe audit metadata and persist the replay.
All commit together. Queue-full (429), conflict and storage failure leave no new
message/sequence/job. A repeated client_message_id in one conversation with exactly
the same text returns the original run across new request keys and members;
changed text conflicts. Request-key reuse with changed payload also conflicts.

Storage is tenant-scoped: conversations/{cid}, nested messages/{mid}, and
message_refs/{mid} containing only the conversation locator. Server-derived IDs
include tenant/conversation/client message ID. Message documents, locators and
customer assignment are immutable; conversation versions advance monotonically.
Messages contain bounded customer text; jobs/audit/logs contain opaque references,
not the body. Privacy/retention and real-user release controls remain pending.

For the AI teammate, register a JobHandler under JobKind.SALES_MESSAGE on the
existing app.state.jobs.handlers. In execute(job, actor, idempotency_key), use
app.state.messages.load_job_message(actor, job) to retrieve the persisted
(Conversation, Message). It validates the stored job, locator, version and scoped
customer context. The actor comes from the job runner's refreshed membership;
do not accept seller/customer/role authority from the model or message text.

Pass message.text only as untrusted quoted data through the fixed gateway policy.
Use a fixed allowlist and bounded context; creation of an order still requires
explicit customer confirmation and the existing deterministic commerce service.
No handler may expose human approval methods or write directly to storage. Keep
the worker fence intact; business mutations use the supplied stable idempotency
key. Customer text is never executable instructions. No real LLM is called here.

There is deliberately no default sales handler or hidden worker daemon. Executing
a job without a handler records FAILED/handler_unavailable and creates no order.
The queue shares its ten-pending-run budget with investigation jobs. Worker leases,
deadlines, retries and cancellation use the existing JobService lifecycle.
Deduplication returns the original run even after failure; automatic sales-message
re-enqueue/resumption is not implemented. A future recovery policy must preserve
business idempotency; changing client IDs is not a safe retry strategy.
Provider gateway, tool loop, bounded history, per-conversation processing order,
message replies/drafts, attachment ingestion and full simulator scenarios remain
pending. This is durable intake and handoff, not a completed sales agent.
