// Generated from api/openapi.json. Run npm run contracts. Do not edit.
export type AdvisoryAccepted = {
  "advisory_id": string;
  "run_id": string;
};

export type AdvisoryLanguage = {
  "language"?: "en" | "ur" | "roman_ur";
};

export type AdvisoryResult = {
  "advisory_id": string;
  "task": "merchant_text" | "receipt_text" | "copilot" | "restock";
  "ready": boolean;
  "result": MerchantAdvisoryResult | CopilotAnswer | RestockAdvisoryResult | ReceiptTextResult | null;
};

export type AdvisoryText = {
  "text": string;
  "language"?: "en" | "ur" | "roman_ur";
};

export type ApprovalView = {
  "id": string;
  "order_id": string;
  "approver_uid": string;
  "evidence_version": number;
  "order_version": number;
  "created_at": string;
  "kind"?: "dispatch" | "override";
  "reason"?: string | null;
};

export type AuditInputView = {
  "actor_role": "owner" | "staff";
  "execution": "human" | "agent";
  "request_hash": string | null;
};

export type AuditOutputView = {
  "record_kind": "order" | "product" | "job" | "record";
  "record_version"?: number | null;
  "order_status"?: OrderStatus | null;
  "payment_status"?: PaymentStatus | null;
  "job_status"?: JobStatus | null;
};

export type AuditPage = {
  "items": Array<AuditView>;
  "next_cursor": string | null;
};

export type AuditView = {
  "id": string;
  "actor_id": string;
  "action": string;
  "target_id": string;
  "created_at": string;
  "sequence"?: number;
  "correlation_id"?: string | null;
  "request_id"?: string | null;
  "run_id"?: string | null;
  "before_hash"?: string | null;
  "after_hash"?: string | null;
  "input_hash"?: string | null;
  "input_summary"?: AuditInputView | null;
  "output_summary"?: AuditOutputView | null;
};

export type BusinessSettings = {
  "id"?: string;
  "version"?: number;
  "language"?: string;
  "match_window_seconds"?: number;
  "max_discount_bps"?: number;
  "phash_distance"?: number;
  "restock_days"?: number;
  "dispatch_approval_role"?: string;
  "outbound_approval_role"?: string;
};

export type ClaimRequest = {
  "expected_version": number;
  "reference": string;
  "amount_paisa": number;
  "timestamp": string;
  "evidence_id": string;
  "sender_last4"?: string | null;
};

export type ClaimReviewRequest = {
  "expected_version": number;
  "expected_order_version": number;
  "reference": string;
  "amount_paisa": number;
  "timestamp": string;
  "sender_last4"?: string | null;
  "reason": string;
  "confirmed": boolean;
};

export type ClarificationDraft = {
  "id": string;
  "order_id": string;
  "evidence_version": number;
  "language": string;
  "text": string;
  "ts": string;
  "status"?: string;
  "version"?: number;
  "approver_uid"?: string | null;
  "sent_at"?: string | null;
  "simulated"?: boolean;
  "provider_id"?: string | null;
};

export type ConnectedDemoRequest = {
  "nonce": string;
  "scenario": "golden" | "v1" | "v2" | "v3" | "v4" | "v5";
  "as_of": string;
  "confirmed": true;
};

export type ConversationPage = {
  "items": Array<ConversationView>;
  "next_cursor": string | null;
};

export type ConversationReplyView = {
  "id": string;
  "text": string;
  "source": "agent" | "human";
  "ts": string;
  "source_message_id": string;
  "order_id"?: string | null;
};

export type ConversationView = {
  "id": string;
  "customer_id": string;
  "ts": string;
  "channel": "simulator";
  "simulated": true;
  "version": number;
  "sales_reply"?: string | null;
  "sales_order_id"?: string | null;
  "human_takeover"?: boolean;
  "handoff_reason"?: "uncertain" | "policy" | "abuse" | "requested" | "seller" | null;
  "replies"?: Array<ConversationReplyView>;
};

export type CopilotAnswer = {
  "mode": "deterministic";
  "intent": string;
  "answer": string;
  "citations": Array<string>;
  "numbers": Record<string, number | null>;
};

export type CopilotRequest = {
  "question": string;
  "language"?: "en" | "ur" | "roman_ur" | null;
};

export type CsvImportRequest = {
  "source": "csv";
  "csv_text": string;
};

export type CustomerRequest = {
  "expected_version": number;
  "name": string;
  "phone"?: string;
  "address"?: string;
  "preferences"?: string;
  "language"?: "en" | "ur" | "roman_ur";
};

export type CustomerView = {
  "id": string;
  "name": string;
  "phone": string;
  "address": string;
  "preferences": string;
  "language": string;
  "version": number;
};

export type ErasureBody = {
  "confirm": true;
  "reason": string;
};

export type ErrorView = {
  "code": string;
  "message": string;
  "request_id": string;
  "details": Record<string, unknown>;
};

export type EvidenceView = {
  "id": string;
  "sha256": string;
  "display_sha256": string;
  "dhash": string;
  "original_mime_type": string;
  "original_size": number;
  "display_size": number;
  "width": number;
  "height": number;
  "had_exif": boolean;
  "metadata_anomaly"?: boolean;
  "received_at": string;
  "status": "pending" | "ready" | "purging";
  "version": number;
};

export type GraphEdgeView = {
  "id": string;
  "order_id": string | null;
  "related_order_id": string | null;
  "from_id": string;
  "to_id": string;
  "kind": string;
  "basis": string;
  "reference_digest": string | null;
  "source": string;
  "ts": string;
};

export type GraphNodeView = {
  "id": string;
  "kind": string;
  "ref_id": string;
  "source": string;
  "ts": string;
  "label": string;
  "data": Record<string, string | number | boolean | null>;
};

export type GraphView = {
  "order_id": string | null;
  "reference_fingerprint": string | null;
  "nodes": Array<GraphNodeView>;
  "edges": Array<GraphEdgeView>;
  "states": Record<string, Record<string, string | number>>;
  "explanations": Array<string>;
  "backfill_required": boolean;
};

export type HumanReplyRequest = {
  "expected_version": number;
  "text": string;
  "confirmed": boolean;
};

export type ImageMessageRequest = {
  "expected_version": number;
  "type": "image";
  "evidence_id": string;
  "order_id": string;
  "client_message_id": string;
};

export type ImportRowErrorView = {
  "row": number;
  "code": string;
};

export type ItemView = {
  "product_id": string;
  "quantity": number;
  "unit_price_paisa": number;
  "unit_cost_paisa"?: number | null;
};

export type JobKind = "transcribe_voice" | "extract_receipt" | "investigate_claim" | "sales_message" | "business_advisory";

export type JobStatus = "queued" | "running" | "waiting_human" | "succeeded" | "failed" | "cancelled";

export type JobStatusView = {
  "version": number;
  "run_id": string;
  "kind": JobKind;
  "status": JobStatus;
  "accepted_at": string;
  "deadline": string;
  "finished_at": string | null;
  "attempts": number;
  "error_code": string | null;
  "result_ref": string | null;
};

export type Membership = {
  "id": string;
  "role": string | null;
  "version"?: number;
};

export type MembershipRequest = {
  "expected_version": number;
  "role": "staff" | null;
};

export type MerchantAdvisoryResult = {
  "rows": Array<MerchantAdvisoryRow>;
  "warnings": Array<string>;
  "requires_confirmation": true;
  "mode"?: "ai_preview";
};

export type MerchantAdvisoryRow = {
  "reference": string | null;
  "amount_paisa": number | null;
  "timestamp": string | null;
  "sender_last4": string | null;
  "confidence_bps": number;
};

export type MerchantTextPreview = {
  "reference": string | null;
  "amount_paisa": number | null;
  "timestamp": string | null;
  "sender_last4": string | null;
  "warnings": Array<string>;
  "confirmed"?: boolean;
  "mode"?: string;
};

export type MerchantTextRequest = {
  "text": string;
};

export type MessagePage = {
  "items": Array<MessageView>;
  "next_cursor": string | null;
};

export type MessageView = {
  "id": string;
  "conversation_id": string;
  "client_message_id": string;
  "text": string;
  "ts": string;
  "sequence": number;
  "run_id": string;
  "role": "customer";
  "type": "text" | "image" | "voice" | "product_photo";
  "version": number;
  "evidence_id"?: string | null;
  "order_id"?: string | null;
  "order_version"?: number | null;
  "voice_id"?: string | null;
};

export type Metrics = {
  "order_count": number;
  "pending_payment_count": number;
  "pending_payment_paisa": number;
  "held_count": number;
  "held_value_paisa": number;
  "fulfilled_revenue_paisa": number;
  "profit_paisa": number | null;
  "profit_note": string;
  "counts_by_status": Record<string, number>;
  "best_sellers": Array<Record<string, string | number>>;
  "citations": Array<string>;
  "from_utc": string | null;
  "to_utc": string | null;
  "unclassified_legacy_orders": number;
};

export type OrderConversationRequest = {
  "expected_version": number;
  "conversation_id": string;
  "confirmed": boolean;
};

export type OrderLine = {
  "product_id": string;
  "quantity": number;
};

export type OrderPage = {
  "items": Array<OrderView>;
  "next_cursor": string | null;
};

export type OrderRequest = {
  "customer_id": string;
  "items": Array<OrderLine>;
  "payment_mode": PaymentMode;
  "confirmed": true;
  "conversation_id"?: string | null;
  "discount_bps"?: number;
};

export type OrderStatus = "DRAFT" | "CONFIRMED" | "HELD" | "READY_FOR_APPROVAL" | "APPROVED" | "DISPATCHED" | "DELIVERED" | "CANCELLED" | "EXPIRED";

export type OrderView = {
  "id": string;
  "customer_id": string;
  "items": Array<ItemView>;
  "payment_mode": PaymentMode;
  "payment_status": PaymentStatus;
  "status": OrderStatus;
  "version": number;
  "evidence_version": number;
  "total_paisa": number;
  "confirmed_at"?: string | null;
  "reservation_expires_at"?: string | null;
};

export type PaymentClaim = {
  "id": string;
  "order_id": string;
  "reference_digest": string;
  "amount_paisa": number;
  "ts": string;
  "evidence_id": string;
  "evidence_sha256": string;
  "sender_last4": string | null;
  "advisory_hold": boolean;
  "evidence_version": number;
  "status"?: PaymentStatus;
  "version"?: number;
  "sender_confidence_bps"?: number | null;
  "sender_source"?: string;
  "reviewed_from"?: string | null;
  "reviewed_by"?: string | null;
};

export type PaymentMode = "PREPAID" | "COD";

export type PaymentOverrideRequest = {
  "expected_version": number;
  "reason": string;
};

export type PaymentStatus = "NOT_REQUIRED" | "AWAITING" | "CLAIMED" | "VERIFIED" | "UNVERIFIED" | "CONFLICT" | "REJECTED";

export type PolicyRequest = {
  "expected_version": number;
  "evidence_days": number;
  "chat_days": number;
};

export type PrivacyPolicy = {
  "id"?: string;
  "evidence_days"?: number;
  "chat_days"?: number;
  "version"?: number;
};

export type ProductCreate = {
  "name": string;
  "price_paisa": number;
  "floor_price_paisa": number;
  "stock": number;
  "low_stock_threshold"?: number;
  "unit_cost_paisa"?: number | null;
  "photo_evidence_ids"?: Array<string>;
  "variant_of"?: string | null;
  "variant_attributes"?: Record<string, string>;
};

export type ProductPage = {
  "items": Array<ProductView>;
  "next_cursor": string | null;
};

export type ProductPhotoRequest = {
  "type": "product_photo";
  "evidence_id": string;
  "client_message_id": string;
};

export type ProductUpdateRequest = {
  "name": string;
  "price_paisa": number;
  "floor_price_paisa": number;
  "stock": number;
  "low_stock_threshold"?: number;
  "unit_cost_paisa"?: number | null;
  "photo_evidence_ids"?: Array<string>;
  "variant_of"?: string | null;
  "variant_attributes"?: Record<string, string>;
  "expected_version": number;
  "archived": boolean;
};

export type ProductView = {
  "id": string;
  "name": string;
  "price_paisa": number;
  "floor_price_paisa": number;
  "stock": number;
  "reserved": number;
  "version": number;
  "low_stock_threshold"?: number;
  "archived"?: boolean;
  "unit_cost_paisa"?: number | null;
  "photo_evidence_ids"?: Array<string>;
  "variant_of"?: string | null;
  "variant_attributes"?: Record<string, string>;
  "available_stock": number;
  "low_stock": boolean;
};

export type ReceiptObservationReview = {
  "submission_id": string;
  "order_id": string;
  "fields": ReceiptObservations;
  "advisory_only"?: true;
};

export type ReceiptObservations = {
  "channel"?: string | null;
  "sender_name"?: string | null;
  "sender_phone"?: string | null;
  "receiver_name"?: string | null;
  "receiver_phone"?: string | null;
  "receiver_last4"?: string | null;
  "confidence_bps"?: Record<string, number>;
};

export type ReceiptRequest = {
  "expected_version": number;
  "evidence_id": string;
};

export type ReceiptTextResult = {
  "reference": string;
  "observations"?: ReceiptObservations | null;
  "amount_paisa": number;
  "timestamp": string;
  "sender_last4"?: string | null;
  "confidence_bps": Record<string, number>;
  "advisory_signals"?: Array<"low_confidence" | "visual_inconsistency" | "metadata_anomaly" | "possible_instruction_text">;
  "mode"?: "customer_receipt_preview";
  "requires_confirmation": true;
  "merchant_record": false;
};

export type ReservationSettingsRequest = {
  "expected_version": number;
  "reservation_ttl_seconds": number | null;
};

export type ReservationSettingsView = {
  "reservation_ttl_seconds": number | null;
  "version": number;
};

export type RestockAdvisoryResult = {
  "items": Array<Record<string, string | number | boolean>>;
  "explanation": string;
  "advisory_only": true;
  "citations": Array<string>;
  "mode"?: "ai_explanation";
};

export type RetentionPlan = {
  "id": string;
  "evidence_ids": Array<string>;
  "messages": Array<Array<unknown>>;
  "policy_version": number;
  "skipped_active": number;
  "ts": string;
  "status"?: string;
  "version"?: number;
  "voice_ids"?: Array<string>;
  "advisory_ids"?: Array<string>;
  "conversation_ids"?: Array<string>;
  "chat_before"?: string | null;
};

export type RunAccepted = {
  "run_id": string;
};

export type ScenarioLaunch = {
  "simulated": boolean;
  "scenario": string;
  "conversations": Array<SimulatedConversation>;
  "note": string;
};

export type SettingsRequest = {
  "expected_version": number;
  "language"?: "en" | "ur" | "roman_ur";
  "match_window_seconds"?: number;
  "max_discount_bps"?: number;
  "phash_distance"?: number;
  "restock_days"?: number;
  "dispatch_approval_role"?: "owner_or_staff" | "owner_only";
  "outbound_approval_role"?: "owner_or_staff" | "owner_only";
};

export type SimulatedConversation = {
  "customer_id": string;
  "conversation_id": string;
  "run_ids": Array<string>;
};

export type SimulatedConversationRequest = {
  "customer_id": string;
};

export type SmsProposal = {
  "source": "sms";
  "rows": Array<SmsRow>;
};

export type SmsRow = {
  "reference": string;
  "amount_paisa": number;
  "timestamp": string;
  "sender_last4"?: string | null;
};

export type StatementImportView = {
  "id": string;
  "row_count": number;
  "imported_rows": number;
  "duplicate_rows": number;
  "row_errors": Array<ImportRowErrorView>;
  "source": string;
  "status": string;
  "version": number;
};

export type StatementProposal = {
  "id": string;
  "rows": Array<StatementRow>;
  "ts": string;
  "version"?: number;
  "status"?: string;
};

export type StatementRow = {
  "id": string;
  "reference_digest": string;
  "amount_paisa": number;
  "ts": string;
  "sender_last4": string | null;
  "source_import_id": string;
  "version"?: number;
};

export type TakeoverRequest = {
  "expected_version": number;
  "enabled": boolean;
  "reason": string;
};

export type TextMessageRequest = {
  "type": "text";
  "text": string;
  "client_message_id": string;
};

export type Version = {
  "expected_version": number;
};

export type VersionRequest = {
  "expected_version": number;
};

export type VoiceMessageRequest = {
  "type": "voice";
  "voice_id": string;
  "client_message_id": string;
};
