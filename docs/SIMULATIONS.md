# Simulation and live-service boundaries

SellerOS currently connects its deployed API to Firebase authentication, Firestore
and private evidence storage. Provider extraction requires an explicitly enabled
worker. A successful background job does not establish payment accuracy or receipt
authenticity.

| Workflow | Current behavior | External effect |
|---|---|---|
| Conversation simulator | Seller submits synthetic customer text, photos or voice; replies are stored in SellerOS | No WhatsApp or Instagram message is sent |
| Quote and customer confirmation | Code computes current prices, floors and stock; each order needs a fresh expiring confirmation | Real database reservations within the selected seller workspace |
| Receipt intake | Records a customer claim and advisory extraction observations | Does not prove payment |
| Merchant statement import | Requires seller review/confirmation of merchant records | Writes merchant evidence used by deterministic reconciliation |
| Clarification draft approval | Marks an explicitly simulated reply as sent when enabled for the seller | No customer is contacted |
| Courier booking and delivery | Records labeled synthetic shipment transitions when enabled | No courier is contacted; no real tracking or shipping label is created |
| Packing preparation | Reviews current customer details; web prints a packing slip, native opens the user-controlled share sheet | Does not book a courier, verify payment or approve dispatch |
| Spoken answers | User starts device/browser text-to-speech | Voice availability depends on installed device voices |
| Evidence map and live audit | Displays server-recorded evidence and audit events within the authenticated seller | No external investigation or bank query |

## Server configuration

- `CHAT_SIMULATOR_ENABLED` enables synthetic conversation intake. Production also
  requires `CHAT_SIMULATOR_SELLER_ID`, limiting it to an explicit demo workspace.
- `WORKFLOW_SIMULATOR_SELLER_ID` separately permits synthetic draft-send and
  fulfillment workflows for one explicit workspace. It defaults to unset.
- `DEMO_ENABLED` remains false in production. Do not enable global demo mode to
  bypass workflow restrictions.
- Existing payment verification, allocation conservation, current human approval,
  membership and version checks still apply to simulated fulfillment.
- These source capabilities are not evidence that current deployment configuration
  has enabled them. Deployment and account activation are separate steps.

## External services not connected

Production WhatsApp/Instagram accounts and courier accounts are not configured.
Supporting every courier requires each provider's documented API, sandbox account,
credentials, tenant/account mapping and acceptance tests. An account name or a
successful simulated job must never be presented as an active integration.

No bank or wallet API is queried automatically. Merchant CSV and confirmed text
are seller-provided evidence; no customer receipt alone is accepted as proof.

## Acceptance still required

Use synthetic customers and receipts during testing. Measure product-photo and
receipt extraction against labeled examples, test microphone/voice availability on
actual devices, verify tenant isolation and obtain current approval before any
real external send or courier booking. No measured accuracy is claimed by the
existence of the extraction adapter or its fake-provider tests.

## Optional sandbox adapter source, default off

`api/adapters/whatsapp.py` implements a default-off sandbox-only channel with
fixed REST destination, signed bounded incoming payloads, phone/tenant binding,
allowlisted senders/recipients, expiring exact-payload approval resolution and no
automatic retries after ambiguous delivery. Tests inject fake/mocked transports;
no actual provider message was sent. It has no registered public webhook and is
not installed in the production outbox. Firebase callback-auth policy and durable
human approval/outbox wiring require review before activation. Never put network
sends inside a retryable Firestore transaction. No real credentials were used.

Reference contracts: https://developers.facebook.com/documentation/business-messaging/whatsapp/overview
and https://whatsapp.github.io/WhatsApp-Nodejs-SDK/api-reference/webhooks/start/
(the latter is archived reference documentation; no SDK was installed).

## Additive connected synthetic setup

POST /simulator/prepare and both Settings workbenches require an authenticated
owner, explicit consent and the existing configured chat-simulator seller gate.
They add fictional products/contacts/chats and synthetic merchant statements using
normal audited services; no reset of old data. Shared and distinct rendered PNGs
are uploaded through private receipt intake. Actual configured sales/extraction
workers must run; no synthetic model success is injected by these production
controls. Verification and human dispatch approval remain normal guarded actions.
CI/isolated fixtures and the memory seed CLI remain recorded/fake, separately
labeled. Source presence does not establish current deployed flags or live quality.
