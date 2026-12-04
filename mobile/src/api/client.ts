import { validateApiOrigin } from "../config/apiOrigin";
import { parseAuditFrame } from "../../../shared/activity";
import type { AuditView } from "./types";
import type {
  AdvisoryAccepted,
  AdvisoryResult,
} from "../../../web/src/lib/contracts";
import {
  IdempotencyTracker,
  isAmbiguousOutcomeStatus,
} from "../utils/idempotency";
import {
  ApprovalView,
  AuditPage,
  BusinessSettings,
  ClaimCreateRequest,
  ClaimReviewRequest,
  ClaimFinding,
  ClarificationDraft,
  ConversationPage,
  ConversationView,
  CopilotAnswer,
  CopilotRequest,
  CsvImportRequest,
  CustomerUpdateRequest,
  CustomerView,
  ErrorView,
  EvidenceView,
  GraphView,
  ImageMessageRequest,
  InventoryRecommendationView,
  JobStatusView,
  MessagePage,
  MetricsView,
  OrderCreateRequest,
  OrderPage,
  OrderView,
  PaymentClaim,
  PaymentOverrideRequest,
  PrivacyPolicyUpdateRequest,
  PrivacyPolicyView,
  ProductCreateRequest,
  ProductPage,
  ProductUpdateRequest,
  ProductView,
  ReservationSettingsView,
  RunAccepted,
  ScenarioLaunchView,
  ShipmentView,
  SmsProposalRequest,
  StatementImportView,
  StatementListPage,
  StatementProposal,
  TextMessageRequest,
} from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  readonly details: Record<string, unknown>;
  readonly isConflict: boolean;
  readonly isUnauthorized: boolean;
  readonly isForbidden: boolean;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    requestId?: string | null;
    details?: Record<string, unknown>;
  }) {
    super(params.message);
    this.name = "ApiError";
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId ?? null;
    this.details = params.details ?? {};
    this.isConflict = params.status === 409;
    this.isUnauthorized = params.status === 401;
    this.isForbidden = params.status === 403;
  }
}

export interface ApiClientConfig {
  baseUrl: string;
  sellerId: string;
  getAuthToken: () => Promise<string | null>;
  onUnauthorized?: () => void;
  onJobAccepted?: (id: string) => void;
  fetchImpl?: typeof fetch;
}

export class SellerOsApiClient {
  private readonly config: ApiClientConfig;
  private readonly idempotency = new IdempotencyTracker();
  private callbacksEnabled = true;

  constructor(config: ApiClientConfig) {
    this.config = {
      ...config,
      baseUrl: validateApiOrigin(config.baseUrl, __DEV__),
    };
  }

  private get fetchFn(): typeof fetch {
    return this.config.fetchImpl ?? fetch;
  }

  private sellerPath(path: string): string {
    const encodedSid = encodeURIComponent(this.config.sellerId);
    return `${this.config.baseUrl.replace(/\/+$/, "")}/sellers/${encodedSid}${path}`;
  }

  activateCallbacks(): void {
    this.callbacksEnabled = true;
  }
  deactivateCallbacks(): void {
    this.callbacksEnabled = false;
  }

  clearIdempotencyKeys(): void {
    this.idempotency.clearAll();
  }

  async watchActivity(
    after: number,
    signal: AbortSignal,
    receive: (event: AuditView) => void,
  ): Promise<void> {
    if (!Number.isSafeInteger(after) || after < 0)
      throw new Error("Invalid activity cursor.");
    const { fetch: streamFetch } = await import("expo/fetch");
    const token = await this.config.getAuthToken();
    if (!token || signal.aborted || !this.callbacksEnabled) return;
    const response = await streamFetch(
      this.sellerPath(`/feed?after=${after}`),
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "text/event-stream",
        },
        signal,
        redirect: "error",
      },
    );
    if (!response.ok)
      throw new ApiError({
        status: response.status,
        code: "feed_unavailable",
        message: "Live activity unavailable. Audit history remains available.",
      });
    if (
      !response.body ||
      !response.headers.get("content-type")?.includes("text/event-stream")
    )
      throw new Error("Invalid activity response.");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (!signal.aborted && this.callbacksEnabled) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        if (buffer.length > 131072)
          throw new Error("Activity buffer exceeds the supported size.");
        let separator: RegExpExecArray | null;
        while ((separator = /\r?\n\r?\n/.exec(buffer))) {
          const event = parseAuditFrame(buffer.slice(0, separator.index));
          buffer = buffer.slice(separator.index + separator[0].length);
          if (event && !signal.aborted && this.callbacksEnabled) receive(event);
        }
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    options?: {
      body?: unknown;
      idempotencySlot?: string;
      rawBody?: BodyInit;
      contentType?: string;
      skipSellerPrefix?: boolean;
    },
  ): Promise<T> {
    const token = await this.config.getAuthToken();
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let serializedBody: BodyInit | undefined;
    if (options?.rawBody !== undefined) {
      serializedBody = options.rawBody;
      if (options.contentType) {
        headers["Content-Type"] = options.contentType;
      }
    } else if (options?.body !== undefined) {
      serializedBody = JSON.stringify(options.body);
      headers["Content-Type"] = "application/json";
    }

    const slot = options?.idempotencySlot;
    if (method !== "GET") {
      const signature =
        typeof serializedBody === "string"
          ? `${method}:${path}:${serializedBody}`
          : `${method}:${path}:binary`;
      const key = slot
        ? this.idempotency.getOrCreate(slot, signature)
        : this.idempotency.getOrCreate(`${method}:${path}`, signature);
      headers["Idempotency-Key"] = key;
    }

    const url = options?.skipSellerPrefix
      ? `${this.config.baseUrl.replace(/\/+$/, "")}${path}`
      : this.sellerPath(path);

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method,
        headers,
        body: serializedBody,
      });
    } catch {
      throw new ApiError({
        status: 0,
        code: "network_error",
        message:
          "Could not reach the SellerOS server. Check your connection and retry.",
      });
    }

    if (slot && !response.ok && !isAmbiguousOutcomeStatus(response.status)) {
      this.idempotency.clear(slot);
    }

    if (!response.ok) {
      if (
        response.status === 401 &&
        this.callbacksEnabled &&
        this.config.onUnauthorized
      ) {
        this.config.onUnauthorized();
      }
      let parsed: Partial<ErrorView> | null = null;
      try {
        parsed = (await response.json()) as Partial<ErrorView>;
      } catch {
        parsed = null;
      }
      throw new ApiError({
        status: response.status,
        code: parsed?.code ?? `http_${response.status}`,
        message:
          parsed?.message ?? `Request failed with status ${response.status}`,
        requestId: parsed?.request_id ?? null,
        details: parsed?.details ?? {},
      });
    }

    const data = await response.json();
    if (slot) this.idempotency.clear(slot);
    if (
      this.callbacksEnabled &&
      method === "POST" &&
      response.status === 202 &&
      data &&
      typeof data.run_id === "string"
    )
      this.config.onJobAccepted?.(data.run_id);
    return data as T;
  }

  // Health
  health(): Promise<{ status: string }> {
    return this.request("GET", "/health", { skipSellerPrefix: true });
  }

  // Metrics & Overview
  getMetrics(): Promise<MetricsView> {
    return this.request("GET", "/metrics");
  }

  getDailySummary(day?: string): Promise<MetricsView> {
    const query = day ? `?day=${encodeURIComponent(day)}` : "";
    return this.request("GET", `/summary/daily${query}`);
  }

  // Orders
  listOrders(params?: {
    limit?: number;
    cursor?: string | null;
  }): Promise<OrderPage> {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.cursor) qs.set("cursor", params.cursor);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request("GET", `/orders${suffix}`);
  }

  createOrder(payload: OrderCreateRequest): Promise<OrderView> {
    return this.request("POST", "/orders", {
      body: payload,
      idempotencySlot: `create-order:${payload.customer_id}:${payload.items.map((i) => `${i.product_id}x${i.quantity}`).join(",")}`,
    });
  }

  getOrder(orderId: string): Promise<OrderView> {
    return this.request("GET", `/orders/${encodeURIComponent(orderId)}`);
  }

  cancelOrder(orderId: string, expectedVersion: number): Promise<OrderView> {
    return this.request(
      "POST",
      `/orders/${encodeURIComponent(orderId)}/cancel`,
      {
        body: { expected_version: expectedVersion },
        idempotencySlot: `cancel:${orderId}:v${expectedVersion}`,
      },
    );
  }

  getOrderShipment(orderId: string): Promise<ShipmentView> {
    return this.request(
      "GET",
      `/orders/${encodeURIComponent(orderId)}/shipment`,
    );
  }

  approveDispatch(
    orderId: string,
    expectedVersion: number,
  ): Promise<ApprovalView> {
    return this.request(
      "POST",
      `/orders/${encodeURIComponent(orderId)}/approve-dispatch`,
      {
        body: { expected_version: expectedVersion },
        idempotencySlot: `approve-dispatch:${orderId}:v${expectedVersion}`,
      },
    );
  }

  dispatchOrder(orderId: string, expectedVersion: number): Promise<OrderView> {
    return this.request(
      "POST",
      `/orders/${encodeURIComponent(orderId)}/dispatch`,
      {
        body: { expected_version: expectedVersion },
        idempotencySlot: `dispatch:${orderId}:v${expectedVersion}`,
      },
    );
  }

  deliverOrder(orderId: string, expectedVersion: number): Promise<OrderView> {
    return this.request(
      "POST",
      `/orders/${encodeURIComponent(orderId)}/deliver`,
      {
        body: { expected_version: expectedVersion },
        idempotencySlot: `deliver:${orderId}:v${expectedVersion}`,
      },
    );
  }

  overridePayment(
    orderId: string,
    payload: PaymentOverrideRequest,
  ): Promise<RunAccepted> {
    return this.request(
      "POST",
      `/orders/${encodeURIComponent(orderId)}/override-payment`,
      {
        body: payload,
        idempotencySlot: `override-payment:${orderId}:v${payload.expected_version}`,
      },
    );
  }

  // Claims, Evidence, Drafts & Graph
  createClaim(
    orderId: string,
    payload: ClaimCreateRequest,
  ): Promise<PaymentClaim> {
    return this.request(
      "POST",
      `/orders/${encodeURIComponent(orderId)}/claims`,
      {
        body: payload,
        idempotencySlot: `claim:${orderId}:${payload.evidence_id}:${payload.reference}`,
      },
    );
  }

  async listClaims(params?: {
    limit?: number;
    cursor?: string | null;
  }): Promise<{
    items: PaymentClaim[];
    next_cursor: string | null;
  }> {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.cursor) qs.set("cursor", params.cursor);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const items = await this.request<PaymentClaim[]>("GET", `/claims${suffix}`);
    return {
      items,
      next_cursor:
        items.length === (params?.limit ?? 50)
          ? (items[items.length - 1]?.id ?? null)
          : null,
    };
  }

  reviewClaim(
    claimId: string,
    payload: ClaimReviewRequest,
  ): Promise<PaymentClaim> {
    return this.request(
      "POST",
      `/claims/${encodeURIComponent(claimId)}/review`,
      {
        body: payload,
        idempotencySlot: `review:${claimId}:v${payload.expected_version}`,
      },
    );
  }

  submitReceipt(
    orderId: string,
    expectedVersion: number,
    evidenceId: string,
  ): Promise<RunAccepted> {
    return this.request(
      "POST",
      `/orders/${encodeURIComponent(orderId)}/receipts`,
      {
        body: { expected_version: expectedVersion, evidence_id: evidenceId },
        idempotencySlot: `receipt:${orderId}:${evidenceId}:v${expectedVersion}`,
      },
    );
  }

  createConversation(customerId: string): Promise<ConversationView> {
    return this.request("POST", "/conversations", {
      body: { customer_id: customerId },
      idempotencySlot: `conversation:${customerId}`,
    });
  }

  getClaim(claimId: string): Promise<PaymentClaim> {
    return this.request("GET", `/claims/${encodeURIComponent(claimId)}`);
  }

  getClaimFindings(claimId: string): Promise<ClaimFinding[]> {
    return this.request(
      "GET",
      `/claims/${encodeURIComponent(claimId)}/findings`,
    );
  }

  reinvestigateClaim(
    claimId: string,
    expectedVersion: number,
  ): Promise<RunAccepted> {
    return this.request(
      "POST",
      `/claims/${encodeURIComponent(claimId)}/reinvestigate`,
      {
        body: { expected_version: expectedVersion },
        idempotencySlot: `reinvestigate:${claimId}:v${expectedVersion}`,
      },
    );
  }

  listDrafts(): Promise<ClarificationDraft[]> {
    return this.request("GET", "/drafts");
  }

  approveDraft(
    draftId: string,
    expectedVersion: number,
  ): Promise<ClarificationDraft> {
    return this.request(
      "POST",
      `/drafts/${encodeURIComponent(draftId)}/approve`,
      {
        body: { expected_version: expectedVersion },
        idempotencySlot: `approve-draft:${draftId}:v${expectedVersion}`,
      },
    );
  }

  getGraph(params: { orderId?: string; txnId?: string }): Promise<GraphView> {
    const qs = new URLSearchParams();
    if (params.orderId) qs.set("order_id", params.orderId);
    if (params.txnId) qs.set("txn_id", params.txnId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request("GET", `/graph${suffix}`);
  }

  getEvidence(evidenceId: string): Promise<EvidenceView> {
    return this.request("GET", `/evidence/${encodeURIComponent(evidenceId)}`);
  }

  getReceiptObservations(id: string): Promise<
    {
      submission_id: string;
      order_id: string;
      fields: {
        confidence_bps: Record<string, number>;
        channel?: string | null;
        sender_name?: string | null;
        sender_phone?: string | null;
        receiver_name?: string | null;
        receiver_phone?: string | null;
        receiver_last4?: string | null;
      };
    }[]
  > {
    return this.request(
      "GET",
      `/evidence/${encodeURIComponent(id)}/observations`,
    );
  }

  uploadEvidence(
    bytes: Blob | ArrayBuffer,
    mimeType: "image/png" | "image/jpeg" | "image/webp",
    uploadId = `upload-evidence:${Date.now()}`,
  ): Promise<EvidenceView> {
    return this.request("POST", "/evidence", {
      rawBody: bytes as BodyInit,
      contentType: mimeType,
      idempotencySlot: uploadId,
    });
  }

  async fetchAuthorizedEvidenceDataUri(evidenceId: string): Promise<string> {
    const token = await this.config.getAuthToken();
    const url = this.sellerPath(
      `/evidence/${encodeURIComponent(evidenceId)}/content`,
    );
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const response = await this.fetchFn(url, { method: "GET", headers });
    if (!response.ok) {
      throw new ApiError({
        status: response.status,
        code: `evidence_fetch_${response.status}`,
        message: "Could not load authorized receipt image.",
      });
    }
    const contentType = response.headers.get("content-type") || "image/png";
    const buf = await response.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i] ?? 0);
    }
    const base64 =
      typeof globalThis.btoa === "function" ? globalThis.btoa(binary) : "";
    return `data:${contentType};base64,${base64}`;
  }

  // Conversations & Messages
  listConversations(params?: {
    limit?: number;
    cursor?: string | null;
  }): Promise<ConversationPage> {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.cursor) qs.set("cursor", params.cursor);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request("GET", `/conversations${suffix}`);
  }

  getConversation(conversationId: string): Promise<ConversationView> {
    return this.request(
      "GET",
      `/conversations/${encodeURIComponent(conversationId)}`,
    );
  }

  controlConversation(
    conversationId: string,
    action: "takeover" | "reply",
    payload: {
      expected_version: number;
      enabled?: boolean;
      reason?: string;
      text?: string;
      confirmed?: boolean;
    },
  ): Promise<ConversationView> {
    return this.request(
      "POST",
      `/conversations/${encodeURIComponent(conversationId)}/${action}`,
      {
        body: payload,
        idempotencySlot: `conversation-control:${conversationId}:${action}:${payload.expected_version}`,
      },
    );
  }

  listMessages(
    conversationId: string,
    params?: { limit?: number; cursor?: string | null },
  ): Promise<MessagePage> {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.cursor) qs.set("cursor", params.cursor);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request(
      "GET",
      `/conversations/${encodeURIComponent(conversationId)}/messages${suffix}`,
    );
  }

  sendMessage(
    conversationId: string,
    payload: TextMessageRequest | ImageMessageRequest,
  ): Promise<RunAccepted> {
    return this.request(
      "POST",
      `/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        body: payload,
        idempotencySlot: `msg:${conversationId}:${payload.client_message_id}`,
      },
    );
  }

  getJob(jobId: string): Promise<JobStatusView> {
    return this.request("GET", `/jobs/${encodeURIComponent(jobId)}`);
  }

  // Customers CRM
  listCustomers(params?: {
    limit?: number;
    cursor?: string | null;
  }): Promise<CustomerView[]> {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.cursor) qs.set("cursor", params.cursor);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request("GET", `/customers${suffix}`);
  }

  getCustomer(customerId: string): Promise<CustomerView> {
    return this.request("GET", `/customers/${encodeURIComponent(customerId)}`);
  }

  upsertCustomer(
    customerId: string,
    payload: CustomerUpdateRequest,
  ): Promise<CustomerView> {
    return this.request("PUT", `/customers/${encodeURIComponent(customerId)}`, {
      body: payload,
      idempotencySlot: `customer:${customerId}:v${payload.expected_version}`,
    });
  }

  listCustomerOrders(customerId: string): Promise<OrderView[]> {
    return this.request(
      "GET",
      `/customers/${encodeURIComponent(customerId)}/orders`,
    );
  }

  // Inventory / Products
  listProducts(params?: {
    limit?: number;
    cursor?: string | null;
  }): Promise<ProductPage> {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.cursor) qs.set("cursor", params.cursor);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request("GET", `/products${suffix}`);
  }

  getProduct(productId: string): Promise<ProductView> {
    return this.request("GET", `/products/${encodeURIComponent(productId)}`);
  }

  createProduct(payload: ProductCreateRequest): Promise<ProductView> {
    return this.request("POST", "/products", {
      body: payload,
      idempotencySlot: `create-product:${payload.name}:${payload.price_paisa}`,
    });
  }

  updateProduct(
    productId: string,
    payload: ProductUpdateRequest,
  ): Promise<ProductView> {
    return this.request("PUT", `/products/${encodeURIComponent(productId)}`, {
      body: payload,
      idempotencySlot: `update-product:${productId}:v${payload.expected_version}`,
    });
  }

  archiveProduct(
    productId: string,
    expectedVersion: number,
  ): Promise<ProductView> {
    return this.request(
      "DELETE",
      `/products/${encodeURIComponent(productId)}`,
      {
        body: { expected_version: expectedVersion },
        idempotencySlot: `archive-product:${productId}:v${expectedVersion}`,
      },
    );
  }

  getInventoryRecommendations(): Promise<InventoryRecommendationView[]> {
    return this.request("GET", "/inventory/recommendations");
  }

  // Statements / Merchant Records
  async listStatements(params?: {
    limit?: number;
    cursor?: string | null;
  }): Promise<StatementListPage> {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.cursor) qs.set("cursor", params.cursor);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const items = await this.request<StatementImportView[]>(
      "GET",
      `/statements${suffix}`,
    );
    return {
      items,
      next_cursor:
        items.length === (params?.limit ?? 50)
          ? (items[items.length - 1]?.id ?? null)
          : null,
    };
  }

  importCsvStatement(payload: CsvImportRequest): Promise<StatementImportView> {
    return this.request("POST", "/statements/import", {
      body: payload,
      idempotencySlot: `csv-import:${payload.source}:${payload.csv_text.length}`,
    });
  }

  createSmsProposal(payload: SmsProposalRequest): Promise<StatementProposal> {
    return this.request("POST", "/statements/proposals", {
      body: payload,
      idempotencySlot: `sms-proposal:${payload.source}:${payload.rows.length}`,
    });
  }

  previewMerchantText(text: string): Promise<{
    reference: string | null;
    amount_paisa: number | null;
    timestamp: string | null;
    sender_last4: string | null;
    warnings: string[];
  }> {
    return this.request("POST", "/statements/preview-text", { body: { text } });
  }

  uploadVoice(
    conversation: string,
    bytes: ArrayBuffer,
    uploadId: string,
  ): Promise<{ id: string; status: string }> {
    return this.request(
      "POST",
      `/conversations/${encodeURIComponent(conversation)}/voice`,
      {
        rawBody: bytes,
        contentType: "audio/wav",
        idempotencySlot: `voice-upload:${uploadId}`,
      },
    );
  }

  sendVoiceMessage(
    conversation: string,
    voiceId: string,
    clientId: string,
  ): Promise<RunAccepted> {
    return this.request(
      "POST",
      `/conversations/${encodeURIComponent(conversation)}/messages`,
      {
        body: { type: "voice", voice_id: voiceId, client_message_id: clientId },
        idempotencySlot: `voice-message:${clientId}`,
      },
    );
  }

  sendProductPhoto(
    conversation: string,
    evidenceId: string,
    clientId: string,
  ): Promise<RunAccepted> {
    return this.request(
      "POST",
      `/conversations/${encodeURIComponent(conversation)}/messages`,
      {
        body: {
          type: "product_photo",
          evidence_id: evidenceId,
          client_message_id: clientId,
        },
        idempotencySlot: `photo-message:${clientId}`,
      },
    );
  }

  uploadCopilotVoice(
    bytes: ArrayBuffer,
    id: string,
  ): Promise<{ voice_id: string; run_id: string }> {
    return this.request("POST", "/copilot/voice", {
      rawBody: bytes,
      contentType: "audio/wav",
      idempotencySlot: `copilot-voice:${id}`,
    });
  }

  getVoiceQuestion(
    id: string,
  ): Promise<{ text: string; confidence_bps: number }> {
    return this.request("GET", `/copilot/voice/${encodeURIComponent(id)}`);
  }

  confirmStatement(
    importId: string,
    expectedVersion: number,
  ): Promise<StatementImportView> {
    return this.request(
      "POST",
      `/statements/${encodeURIComponent(importId)}/confirm`,
      {
        body: { expected_version: expectedVersion },
        idempotencySlot: `confirm-statement:${importId}:v${expectedVersion}`,
      },
    );
  }

  linkOrderConversation(
    oid: string,
    expectedVersion: number,
    cid: string,
  ): Promise<OrderView> {
    return this.request(
      "POST",
      `/orders/${encodeURIComponent(oid)}/link-conversation`,
      {
        body: {
          expected_version: expectedVersion,
          conversation_id: cid,
          confirmed: true,
        },
        idempotencySlot: `link-conversation:${oid}:${cid}:v${expectedVersion}`,
      },
    );
  }

  // Audit & Activity
  listAudit(params?: {
    limit?: number;
    cursor?: string | null;
    action?: string;
    actor_id?: string;
    target_id?: string;
  }): Promise<AuditPage> {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    if (params?.cursor) qs.set("cursor", params.cursor);
    if (params?.action) qs.set("action", params.action);
    if (params?.actor_id) qs.set("actor_id", params.actor_id);
    if (params?.target_id) qs.set("target_id", params.target_id);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request("GET", `/audit${suffix}`);
  }

  // Copilot (read-only deterministic)
  requestAdvisory(
    task: "merchant_text" | "receipt_text" | "copilot" | "restock",
    text: string,
    language: "en" | "ur" | "roman_ur",
  ): Promise<AdvisoryAccepted> {
    const paths = {
      merchant_text: "/statements/extract-text",
      receipt_text: "/claims/extract-text",
      copilot: "/copilot/ask-ai",
      restock: "/inventory/explain",
    } as const;
    const body = task === "restock" ? { language } : { text, language };
    return this.request("POST", paths[task], {
      body,
      idempotencySlot: `advisory:${task}:${JSON.stringify(body)}`,
    });
  }

  getAdvisory(id: string): Promise<AdvisoryResult> {
    return this.request("GET", `/advisories/${encodeURIComponent(id)}`);
  }

  askCopilot(payload: CopilotRequest): Promise<CopilotAnswer> {
    return this.request("POST", "/copilot/ask", {
      body: payload,
    });
  }

  // Simulator Demo Scenarios
  launchScenario(scenarioName: string): Promise<ScenarioLaunchView> {
    return this.request(
      "POST",
      `/simulator/scenarios/${encodeURIComponent(scenarioName)}`,
      {
        idempotencySlot: `scenario:${scenarioName}:${Date.now()}`,
      },
    );
  }

  // Owner Settings & Privacy
  getBusinessSettings(): Promise<BusinessSettings> {
    return this.request("GET", "/settings/business");
  }

  updateBusinessSettings(
    payload: BusinessSettings & { expected_version: number },
  ): Promise<BusinessSettings> {
    return this.request("PUT", "/settings/business", {
      body: payload,
      idempotencySlot: `biz-settings:v${payload.expected_version}`,
    });
  }

  getReservationSettings(): Promise<ReservationSettingsView> {
    return this.request("GET", "/settings");
  }

  updateReservationSettings(payload: {
    expected_version: number;
    reservation_ttl_seconds: number | null;
  }): Promise<ReservationSettingsView> {
    return this.request("POST", "/settings", {
      body: payload,
      idempotencySlot: `res-settings:v${payload.expected_version}`,
    });
  }

  getPrivacyPolicy(): Promise<PrivacyPolicyView> {
    return this.request("GET", "/privacy/policy");
  }

  updatePrivacyPolicy(
    payload: PrivacyPolicyUpdateRequest,
  ): Promise<PrivacyPolicyView> {
    return this.request("PUT", "/privacy/policy", {
      body: payload,
      idempotencySlot: `privacy-policy:v${payload.expected_version}`,
    });
  }
  listMembers(
    cursor?: string,
  ): Promise<
    { id: string; role: "owner" | "staff" | null; version: number }[]
  > {
    return this.request(
      "GET",
      `/members?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
  }
  changeMember(
    uid: string,
    expected_version: number,
    role: "staff" | null,
  ): Promise<unknown> {
    return this.request("PUT", `/members/${encodeURIComponent(uid)}`, {
      body: { expected_version, role },
      idempotencySlot: `member:${uid}:v${expected_version}:${role}`,
    });
  }
  exportPrivatePage(
    collection: string,
    cursor?: string,
    conversation?: string,
  ): Promise<{
    collection: string;
    items: unknown[];
    next_cursor: string | null;
  }> {
    return this.request(
      "GET",
      `/privacy/export?collection=${encodeURIComponent(collection)}&limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}${conversation ? `&conversation_id=${encodeURIComponent(conversation)}` : ""}`,
    );
  }
  requestErasure(
    reason: string,
  ): Promise<{ id: string; phase: string; version: number }> {
    return this.request("POST", "/privacy/erasure", {
      body: { confirm: true, reason },
      idempotencySlot: `erasure:${reason}`,
    });
  }
  erasureStatus(
    id: string,
  ): Promise<{ id: string; phase: string; version: number }> {
    return this.request("GET", `/privacy/erasure/${encodeURIComponent(id)}`);
  }
  advanceErasure(
    id: string,
    expected_version: number,
  ): Promise<{ id: string; phase: string; version: number }> {
    return this.request(
      "POST",
      `/privacy/erasure/${encodeURIComponent(id)}/advance`,
      {
        body: { expected_version },
        idempotencySlot: `erase-step:${id}:v${expected_version}`,
      },
    );
  }

  prepareConnectedDemo(payload: {
    nonce: string;
    scenario: string;
    as_of: string;
    confirmed: true;
  }): Promise<ConnectedDemoView> {
    return this.request("POST", "/simulator/prepare", {
      body: payload,
      idempotencySlot: `connected-demo:${payload.nonce}`,
    });
  }
}

export type ConnectedDemoView = {
  simulated: true;
  scenario: string;
  conversations: {
    name: string;
    conversation_id: string;
    customer_id: string;
    run_id: string;
  }[];
  receipts: { png_base64: string; reference: string; name: string }[];
  late_statement_csv: string;
};
