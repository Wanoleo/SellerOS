/**
 * Strict TypeScript contract types derived from api/openapi.json (SellerOS API v0.1.0).
 * Never invent fields or loosen financial/status enums.
 */

export type PaymentStatus =
  | "NOT_REQUIRED"
  | "AWAITING"
  | "CLAIMED"
  | "VERIFIED"
  | "UNVERIFIED"
  | "CONFLICT"
  | "REJECTED";

export type OrderStatus =
  | "DRAFT"
  | "CONFIRMED"
  | "HELD"
  | "READY_FOR_APPROVAL"
  | "APPROVED"
  | "DISPATCHED"
  | "DELIVERED"
  | "CANCELLED"
  | "EXPIRED";

export type PaymentMode = "PREPAID" | "COD";

export type JobKind =
  | "transcribe_voice"
  | "extract_receipt"
  | "investigate_claim"
  | "sales_message";

export type JobStatus =
  "queued" | "running" | "waiting_human" | "succeeded" | "failed" | "cancelled";

export interface ErrorView {
  code: string;
  message: string;
  request_id: string;
  details: Record<string, unknown>;
}

export interface ItemView {
  product_id: string;
  quantity: number;
  unit_price_paisa: number;
  unit_cost_paisa?: number | null;
}

export interface OrderLineInput {
  product_id: string;
  quantity: number;
}

export interface OrderCreateRequest {
  customer_id: string;
  items: OrderLineInput[];
  payment_mode: PaymentMode;
  confirmed: true;
  conversation_id?: string | null;
  discount_bps?: number;
}

export interface OrderView {
  id: string;
  customer_id: string;
  items: ItemView[];
  payment_mode: PaymentMode;
  payment_status: PaymentStatus;
  status: OrderStatus;
  version: number;
  evidence_version: number;
  total_paisa: number;
  confirmed_at?: string | null;
  reservation_expires_at?: string | null;
}

export interface OrderPage {
  items: OrderView[];
  next_cursor: string | null;
}

export interface ConversationView {
  handoff_reason?:
    "uncertain" | "policy" | "abuse" | "requested" | "seller" | null;
  human_takeover?: boolean;
  replies?: {
    id: string;
    text: string;
    source: "agent" | "human";
    ts: string;
    source_message_id: string;
    order_id?: string | null;
  }[];
  sales_reply?: string | null;
  sales_order_id?: string | null;
  id: string;
  customer_id: string;
  ts: string;
  channel: string;
  simulated: boolean;
  version: number;
}

export interface ConversationPage {
  items: ConversationView[];
  next_cursor: string | null;
}

export interface MessageView {
  id: string;
  conversation_id: string;
  client_message_id: string;
  text: string;
  ts: string;
  sequence: number;
  run_id: string;
  role: string;
  type: string;
  version: number;
  evidence_id?: string | null;
  order_id?: string | null;
  order_version?: number | null;
  voice_id?: string | null;
}

export interface MessagePage {
  items: MessageView[];
  next_cursor: string | null;
}

export interface TextMessageRequest {
  type: "text";
  client_message_id: string;
  text: string;
  role?: "customer" | "seller";
}

export interface ImageMessageRequest {
  type: "image";
  client_message_id: string;
  evidence_id: string;
  order_id?: string | null;
  order_version?: number | null;
  text?: string;
}

export interface ClaimCreateRequest {
  expected_version: number;
  reference: string;
  amount_paisa: number;
  timestamp: string;
  evidence_id: string;
  sender_last4?: string | null;
}

export interface PaymentClaim {
  reviewed_from?: string | null;
  reviewed_by?: string | null;
  id: string;
  order_id: string;
  reference_digest: string;
  amount_paisa: number;
  ts: string;
  evidence_id: string;
  evidence_sha256: string;
  sender_last4: string | null;
  advisory_hold: boolean;
  evidence_version: number;
  status?: PaymentStatus;
  version?: number;
  sender_confidence_bps?: number | null;
  sender_source?: string;
}

export interface ClaimFinding {
  code?: string;
  rule?: string;
  severity?: string;
  message?: string;
  [key: string]: unknown;
}

export interface ApprovalView {
  id: string;
  order_id: string;
  approver_uid: string;
  evidence_version: number;
  order_version: number;
  created_at: string;
  kind?: string;
  reason?: string | null;
}

export interface EvidenceView {
  id: string;
  sha256: string;
  display_sha256: string;
  dhash: string;
  original_mime_type: string;
  original_size: number;
  display_size: number;
  width: number;
  height: number;
  had_exif: boolean;
  received_at: string;
  status: string;
  version: number;
}

export interface GraphNodeView {
  id: string;
  kind: string;
  ref_id: string;
  source: string;
  ts: string;
  label: string;
  data: Record<string, string | number | boolean | null>;
}

export interface GraphEdgeView {
  id: string;
  order_id: string | null;
  related_order_id: string | null;
  from_id: string;
  to_id: string;
  kind: string;
  basis: string;
  reference_digest: string | null;
  source: string;
  ts: string;
}

export interface GraphView {
  order_id: string | null;
  reference_fingerprint: string | null;
  nodes: GraphNodeView[];
  edges: GraphEdgeView[];
  states: Record<string, unknown>;
  explanations: string[];
  backfill_required: boolean;
}

export interface MetricsView {
  order_count: number;
  pending_payment_count: number;
  pending_payment_paisa: number;
  held_count: number;
  held_value_paisa: number;
  fulfilled_revenue_paisa: number;
  profit_paisa: number | null;
  profit_note: string;
  counts_by_status: Record<string, number>;
  best_sellers: Record<string, unknown>[];
  citations: string[];
  from_utc: string | null;
  to_utc: string | null;
  unclassified_legacy_orders: number;
}

export interface ProductCreateRequest {
  name: string;
  price_paisa: number;
  floor_price_paisa: number;
  stock: number;
  low_stock_threshold?: number;
  unit_cost_paisa?: number | null;
  photo_evidence_ids?: string[];
  variant_of?: string | null;
  variant_attributes?: Record<string, string>;
}

export interface ProductUpdateRequest extends ProductCreateRequest {
  expected_version: number;
  archived: boolean;
}

export interface ProductView {
  id: string;
  name: string;
  price_paisa: number;
  floor_price_paisa: number;
  stock: number;
  reserved: number;
  version: number;
  low_stock_threshold?: number;
  archived?: boolean;
  unit_cost_paisa?: number | null;
  photo_evidence_ids?: string[];
  variant_of?: string | null;
  variant_attributes?: Record<string, string>;
  available_stock: number;
  low_stock: boolean;
}

export interface ProductPage {
  items: ProductView[];
  next_cursor: string | null;
}

export interface InventoryRecommendationView {
  product_id?: string;
  name?: string;
  available_stock?: number;
  recommended_order_qty?: number;
  reason?: string;
  [key: string]: string | number | boolean | undefined;
}

export interface AuditView {
  id: string;
  actor_id: string;
  action: string;
  target_id: string;
  created_at: string;
  sequence?: number;
  correlation_id?: string | null;
  request_id?: string | null;
  run_id?: string | null;
  before_hash?: string | null;
  after_hash?: string | null;
  input_hash?: string | null;
  input_summary?: {
    actor_role: "owner" | "staff";
    execution: "human" | "agent";
    request_hash: string | null;
  } | null;
  output_summary?: {
    record_kind: "order" | "product" | "job" | "record";
    record_version?: number | null;
    order_status?: string | null;
    payment_status?: string | null;
    job_status?: string | null;
  } | null;
}

export interface AuditPage {
  items: AuditView[];
  next_cursor: string | null;
}

export interface ImportRowErrorView {
  row: number;
  error: string;
}

export interface StatementImportView {
  id: string;
  row_count: number;
  imported_rows: number;
  duplicate_rows: number;
  row_errors: ImportRowErrorView[];
  source: string;
  status: string;
  version: number;
}

export interface StatementListPage {
  items: StatementImportView[];
  next_cursor: string | null;
}

export interface CsvImportRequest {
  source: string;
  csv_text: string;
}

export interface SmsRow {
  reference: string;
  amount_paisa: number;
  timestamp: string;
  sender_last4?: string | null;
}

export interface SmsProposalRequest {
  source: string;
  rows: SmsRow[];
}

export interface StatementProposal {
  id: string;
  rows: Record<string, unknown>[];
  ts: string;
  version?: number;
  status?: string;
}

export interface BusinessSettings {
  dispatch_approval_role?: "owner_only" | "owner_or_staff";
  outbound_approval_role?: "owner_only" | "owner_or_staff";
  id?: string;
  version?: number;
  language?: string;
  match_window_seconds?: number;
  max_discount_bps?: number;
  phash_distance?: number;
  restock_days?: number;
}

export interface ReservationSettingsView {
  reservation_ttl_seconds: number | null;
  version: number;
}

export interface PrivacyPolicyView {
  id?: string;
  evidence_days: number;
  chat_days: number;
  version: number;
}

export interface PrivacyPolicyUpdateRequest {
  expected_version: number;
  evidence_days: number;
  chat_days: number;
}

export interface CopilotRequest {
  question: string;
  language?: "en" | "ur" | "roman_ur";
}

export interface CopilotAnswer {
  mode: string;
  intent: string;
  answer: string;
  citations: string[];
  numbers: Record<string, unknown>;
}

export interface JobStatusView {
  version: number;
  run_id: string;
  kind: JobKind;
  status: JobStatus;
  accepted_at: string;
  deadline: string;
  finished_at: string | null;
  attempts: number;
  error_code: string | null;
  result_ref: string | null;
}

export type CustomerLanguage = "en" | "ur" | "roman_ur";

export interface CustomerView {
  id: string;
  name: string;
  phone: string;
  address: string;
  preferences: string;
  language: string;
  version: number;
}

export interface CustomerUpdateRequest {
  expected_version: number;
  name: string;
  phone?: string;
  address?: string;
  preferences?: string;
  language?: CustomerLanguage;
}

export interface ClarificationDraft {
  id: string;
  order_id: string;
  evidence_version: number;
  language: string;
  text: string;
  ts: string;
  status?: string;
  version?: number;
  approver_uid?: string | null;
  sent_at?: string | null;
  simulated?: boolean;
}

export interface ScenarioLaunchView {
  simulated: boolean;
  scenario: string;
  conversations: Record<string, unknown>[];
  note: string;
}

export interface RunAccepted {
  run_id: string;
}

export interface VersionRequest {
  expected_version: number;
}

export interface PaymentOverrideRequest {
  expected_version: number;
  reason: string;
}

export interface ShipmentView {
  id?: string;
  order_id?: string;
  courier?: string;
  carrier?: string;
  tracking_number?: string;
  tracking_id?: string;
  approved_at?: string;
  dispatched_at?: string;
  delivered_at?: string;
  status?: string;
  simulated?: boolean;
  [key: string]: string | boolean | undefined;
}

export interface ClaimReviewRequest {
  expected_version: number;
  expected_order_version: number;
  reference: string;
  amount_paisa: number;
  timestamp: string;
  sender_last4: string | null;
  reason: string;
  confirmed: true;
}
