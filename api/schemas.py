from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from api.domain.jobs import JobKind, JobStatus
from api.domain.models import OrderStatus, PaymentMode, PaymentStatus


class ErrorView(BaseModel):
    code: str
    message: str
    request_id: str
    details: dict[str, object]


class RunAccepted(BaseModel):
    run_id: str


class EvidenceView(BaseModel):
    id: str
    sha256: str
    display_sha256: str
    dhash: str
    original_mime_type: str
    original_size: int
    display_size: int
    width: int
    height: int
    had_exif: bool
    metadata_anomaly: bool = False
    received_at: datetime
    status: Literal["pending", "ready", "purging"]
    version: int


class JobStatusView(BaseModel):
    version: int
    run_id: str
    kind: JobKind
    status: JobStatus
    accepted_at: datetime
    deadline: datetime
    finished_at: datetime | None
    attempts: int
    error_code: str | None
    result_ref: str | None


class ConversationReplyView(BaseModel):
    id: str
    text: str
    source: Literal["agent", "human"]
    ts: datetime
    source_message_id: str
    order_id: str | None = None


class ConversationView(BaseModel):
    id: str
    customer_id: str
    ts: datetime
    channel: Literal["simulator"]
    simulated: Literal[True]
    version: int
    sales_reply: str | None = None
    sales_order_id: str | None = None
    human_takeover: bool = False
    handoff_reason: (
        Literal["uncertain", "policy", "abuse", "requested", "seller"] | None
    ) = None
    replies: list[ConversationReplyView] = Field(default_factory=list)


class ConversationPage(BaseModel):
    items: list[ConversationView]
    next_cursor: str | None


class MessageView(BaseModel):
    id: str
    conversation_id: str
    client_message_id: str
    text: str
    ts: datetime
    sequence: int
    run_id: str
    role: Literal["customer"]
    type: Literal["text", "image", "voice", "product_photo"]
    version: int
    evidence_id: str | None = None
    order_id: str | None = None
    order_version: int | None = None
    voice_id: str | None = None


class MessagePage(BaseModel):
    items: list[MessageView]
    next_cursor: str | None


class ProductView(BaseModel):
    id: str
    name: str
    price_paisa: int
    floor_price_paisa: int
    stock: int
    reserved: int
    version: int
    low_stock_threshold: int = 3
    archived: bool = False
    unit_cost_paisa: int | None = None
    photo_evidence_ids: list[str] = []
    variant_of: str | None = None
    variant_attributes: dict[str, str] = {}
    available_stock: int
    low_stock: bool


class ProductPage(BaseModel):
    items: list[ProductView]
    next_cursor: str | None


class ItemView(BaseModel):
    product_id: str
    quantity: int
    unit_price_paisa: int
    unit_cost_paisa: int | None = None


class OrderView(BaseModel):
    id: str
    customer_id: str
    items: list[ItemView]
    payment_mode: PaymentMode
    payment_status: PaymentStatus
    status: OrderStatus
    version: int
    evidence_version: int
    total_paisa: int
    confirmed_at: datetime | None = None
    reservation_expires_at: datetime | None = None


class ReservationSettingsView(BaseModel):
    reservation_ttl_seconds: int | None
    version: int


class OrderPage(BaseModel):
    items: list[OrderView]
    next_cursor: str | None


class ApprovalView(BaseModel):
    id: str
    order_id: str
    approver_uid: str
    evidence_version: int
    order_version: int
    created_at: datetime
    kind: Literal["dispatch", "override"] = "dispatch"
    reason: str | None = None


class AuditInputView(BaseModel):
    actor_role: Literal["owner", "staff"]
    execution: Literal["human", "agent"]
    request_hash: str | None


class AuditOutputView(BaseModel):
    record_kind: Literal["order", "product", "job", "record"]
    record_version: int | None = None
    order_status: OrderStatus | None = None
    payment_status: PaymentStatus | None = None
    job_status: JobStatus | None = None


class AuditView(BaseModel):
    id: str
    actor_id: str
    action: str
    target_id: str
    created_at: datetime
    sequence: int = 0
    correlation_id: str | None = None
    request_id: str | None = None
    run_id: str | None = None
    before_hash: str | None = None
    after_hash: str | None = None
    input_hash: str | None = None
    input_summary: AuditInputView | None = None
    output_summary: AuditOutputView | None = None


class AuditPage(BaseModel):
    items: list[AuditView]
    next_cursor: str | None


class ImportRowErrorView(BaseModel):
    row: int
    code: str


class StatementImportView(BaseModel):
    id: str
    row_count: int
    imported_rows: int
    duplicate_rows: int
    row_errors: list[ImportRowErrorView]
    source: str
    status: str
    version: int


class GraphNodeView(BaseModel):
    id: str
    kind: str
    ref_id: str
    source: str
    ts: datetime
    label: str
    data: dict[str, str | int | bool | None]


class GraphEdgeView(BaseModel):
    id: str
    order_id: str | None
    related_order_id: str | None
    from_id: str
    to_id: str
    kind: str
    basis: str
    reference_digest: str | None
    source: str
    ts: datetime


class GraphView(BaseModel):
    order_id: str | None
    reference_fingerprint: str | None
    nodes: list[GraphNodeView]
    edges: list[GraphEdgeView]
    states: dict[str, dict[str, str | int]]
    explanations: list[str]
    backfill_required: bool
