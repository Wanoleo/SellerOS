# SellerOS Mobile — Integration Notes & API Gaps

Derived strictly against `api/openapi.json` (SellerOS API v0.1.0, 56 paths). No backend files were modified by the mobile workstream.

## Discovered API Gaps

### 1. Seller Membership & Role Discovery (`GET /me` or `GET /sellers`)
- **Current contract**: Every seller route is scoped under `/sellers/{sid}/...`. There is no endpoint to list which `seller_id`s an authenticated Firebase user belongs to, or to return the user's current role (`owner` vs `staff`) and business display name.
- **Needed**: `GET /me` returning `{ uid, memberships: [{ seller_id, role, business_name }] }`.
- **User impact**: Mobile sign-in currently requires entering `seller_id` manually (pre-filled with `demo-bakery` in local emulator mode), displays `seller_id` instead of a friendly business display name in API mode, and discovers staff restrictions via `403 Forbidden` responses on owner-only actions (such as settings updates and payment reconsideration) rather than pre-hiding owner-only controls.

### 2. Server-Side Search & Filter Params on Orders and Conversations
- **Current contract**:
  - `GET /sellers/{sid}/orders` accepts only `?limit,cursor`.
  - `GET /sellers/{sid}/conversations` accepts only `?limit,cursor`.
- **Needed**: Optional query parameters (`?status=`, `?payment_status=`, `?q=` on orders; `?q=`, `?needs_review=`, `?unread=` on conversations, plus last-message preview snippet and linked `order_id` on `ConversationView`).
- **User impact**: Mobile filters and searches only across currently loaded pages. In API mode, conversation rows cannot show last-message snippets, unread indicators, or payment-review badges without N+1 requests per conversation.

### 3. Customer & Product Display Names on `OrderView`
- **Current contract**: `OrderView` returns `customer_id` and `items[].product_id`, without denormalized customer display name or product title.
- **Needed**: Optional `customer_name` on `OrderView` and `product_name` on `ItemView` (or batch lookup endpoints).
- **User impact**: In API mode, order lists display `customer_id` and `product_id` unless separate `GET /customers/{cid}` and `GET /products/{pid}` calls are issued per row.

### 4. Native SSE Streaming vs Foreground Polling (`GET /sellers/{sid}/feed`)
- **Current contract**: `GET /sellers/{sid}/feed` returns `text/event-stream` with `Authorization: Bearer` header and `Last-Event-ID` / `?after` cursor (tokens are never placed in URLs).
- **Mobile runtime limitation**: React Native's default `fetch` on Android/iOS buffers response bodies rather than exposing incremental `ReadableStream` chunks without a custom native streaming module.
- **Current mitigation**: Mobile uses documented foreground polling on supported read endpoints (`/metrics`, `/orders`, `/conversations`, `/conversations/{cid}/messages`, `/audit`) with 15–30s intervals while active, and pauses polling when offline. No tokens are ever placed in URLs.

### 5. Voice Intake Format (`POST /sellers/{sid}/conversations/{cid}/voice`)
- **Current contract**: Strictly requires `audio/wav` mono 16-bit 16 kHz PCM WAV, <=30s, <=1 MiB.
- **Mobile runtime limitation**: Standard Expo audio recording produces M4A/AAC on iOS/Android. Converting to 16 kHz mono PCM WAV requires a native PCM recorder or encoder module tested on device.
- **Current mitigation**: Voice action in chat is visibly disabled with an honest disclosure modal explaining the PCM WAV requirement. Mobile never renames AAC/M4A files to `.wav`.

### 6. Pending AI Job Polling UX
- **Current contract**: `POST /conversations/{cid}/messages`, `POST /claims/{cid}/reinvestigate`, and `POST /orders/{oid}/override-payment` return `{ run_id }` (`RunAccepted`), and `GET /sellers/{sid}/jobs/{job_id}` returns `JobStatusView` (`queued | running | waiting_human | succeeded | failed | cancelled`).
- **User impact**: Mobile displays `run_id` feedback on submission and exposes `apiClient.getJob(jobId)`; a dedicated active-jobs drawer can be added once AI handlers are configured in the backend.
