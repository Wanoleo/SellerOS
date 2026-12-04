from dataclasses import dataclass, field
from datetime import datetime, timedelta
from enum import StrEnum
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from api.domain.advisory import AdvisoryRequest
    from api.domain.backend import (
        BusinessSettings,
        ClarificationDraft,
        Investigation,
        ReceiptSubmission,
        StatementProposal,
    )
    from api.domain.customers import CustomerProfile
    from api.domain.evidence import Evidence
    from api.domain.graph import GraphEdge, GraphNode
    from api.domain.jobs import Job
    from api.domain.limits import RateWindow
    from api.domain.messages import Conversation, Message, MessageRef
    from api.domain.payments import PaymentClaim
    from api.domain.privacy import ErasureRequest, PrivacyPolicy, RetentionPlan
    from api.domain.reservations import ReservationSettings
    from api.domain.voice import VoiceAsset


class DomainError(Exception):
    def __init__(self, code: str, message: str, status: int = 409) -> None:
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def identifier(value: str) -> str:
    if (
        not value
        or len(value) > 128
        or not all(c.isascii() and (c.isalnum() or c in "-_") for c in value)
    ):
        raise DomainError("invalid_id", "Invalid identifier", 422)
    return value


def integer(value: int, *, minimum: int = 0) -> int:
    if type(value) is not int or value < minimum or value > 9_007_199_254_740_991:
        raise DomainError("invalid_number", "Invalid integer value", 422)
    return value


class Role(StrEnum):
    OWNER = "owner"
    STAFF = "staff"


class OrderStatus(StrEnum):
    DRAFT = "DRAFT"
    CONFIRMED = "CONFIRMED"
    HELD = "HELD"
    READY_FOR_APPROVAL = "READY_FOR_APPROVAL"
    APPROVED = "APPROVED"
    DISPATCHED = "DISPATCHED"
    DELIVERED = "DELIVERED"
    CANCELLED = "CANCELLED"
    EXPIRED = "EXPIRED"


class PaymentStatus(StrEnum):
    NOT_REQUIRED = "NOT_REQUIRED"
    AWAITING = "AWAITING"
    CLAIMED = "CLAIMED"
    VERIFIED = "VERIFIED"
    UNVERIFIED = "UNVERIFIED"
    CONFLICT = "CONFLICT"
    REJECTED = "REJECTED"


class PaymentMode(StrEnum):
    PREPAID = "PREPAID"
    COD = "COD"


@dataclass(frozen=True)
class Actor:
    uid: str
    seller_id: str
    role: Role

    def __post_init__(self) -> None:
        identifier(self.uid)
        identifier(self.seller_id)
        if not isinstance(self.role, Role):
            raise DomainError("invalid_role", "Invalid role", 403)


@dataclass(frozen=True)
class Product:
    id: str
    name: str
    price_paisa: int
    floor_price_paisa: int
    stock: int
    reserved: int = 0
    version: int = 1
    low_stock_threshold: int = 3
    archived: bool = False
    unit_cost_paisa: int | None = None
    photo_evidence_ids: tuple[str, ...] = ()
    variant_of: str | None = None
    variant_attributes: tuple[tuple[str, str], ...] = ()

    def __post_init__(self) -> None:
        identifier(self.id)
        if self.unit_cost_paisa is not None:
            integer(self.unit_cost_paisa)
        if len(self.photo_evidence_ids) > 8 or len(set(self.photo_evidence_ids)) != len(
            self.photo_evidence_ids
        ):
            raise DomainError(
                "invalid_photos", "At most eight unique product photos are allowed", 422
            )
        for reference in self.photo_evidence_ids:
            identifier(reference)
        if self.variant_of is not None:
            identifier(self.variant_of)
            if self.variant_of == self.id:
                raise DomainError(
                    "invalid_variant", "A product cannot be its own parent", 422
                )
        if len(self.variant_attributes) > 8 or len(
            dict(self.variant_attributes)
        ) != len(self.variant_attributes):
            raise DomainError(
                "invalid_variant",
                "At most eight unique variant attributes are allowed",
                422,
            )
        if any(
            not key.strip() or len(key) > 40 or not value.strip() or len(value) > 80
            for key, value in self.variant_attributes
        ):
            raise DomainError("invalid_variant", "Invalid variant attributes", 422)
        if self.variant_attributes and self.variant_of is None:
            raise DomainError(
                "invalid_variant", "Variant attributes require a parent product", 422
            )
        for value in (
            self.price_paisa,
            self.floor_price_paisa,
            self.stock,
            self.reserved,
        ):
            integer(value)
        integer(self.version, minimum=1)
        integer(self.low_stock_threshold)
        if type(self.archived) is not bool:
            raise DomainError("invalid_product", "Archived must be a boolean", 422)
        if (
            not isinstance(self.name, str)
            or not self.name.strip()
            or len(self.name) > 200
        ):
            raise DomainError("invalid_product", "Product name is required", 422)
        if (
            self.floor_price_paisa > self.price_paisa
            or self.reserved > self.stock
            or self.archived
            and self.reserved != 0
        ):
            raise DomainError("invalid_product", "Invalid product constraints", 422)


@dataclass(frozen=True)
class OrderItem:
    product_id: str
    quantity: int
    unit_price_paisa: int
    unit_cost_paisa: int | None = None

    def __post_init__(self) -> None:
        identifier(self.product_id)
        integer(self.quantity, minimum=1)
        integer(self.unit_price_paisa)
        integer(self.quantity * self.unit_price_paisa)
        if self.unit_cost_paisa is not None:
            integer(self.unit_cost_paisa)
            integer(self.quantity * self.unit_cost_paisa)


@dataclass(frozen=True)
class Order:
    id: str
    customer_id: str
    items: tuple[OrderItem, ...]
    payment_mode: PaymentMode
    payment_status: PaymentStatus
    status: OrderStatus = OrderStatus.CONFIRMED
    version: int = 1
    evidence_version: int = 0
    confirmed_at: datetime | None = None
    reservation_expires_at: datetime | None = None

    def __post_init__(self) -> None:
        identifier(self.id)
        identifier(self.customer_id)
        if not self.items or len(self.items) > 100:
            raise DomainError("invalid_items", "Order requires 1 to 100 items", 422)
        if len({i.product_id for i in self.items}) != len(self.items):
            raise DomainError("duplicate_item", "Combine duplicate product lines", 422)
        integer(self.version, minimum=1)
        integer(self.evidence_version)
        integer(self.total_paisa)
        for timestamp in (self.confirmed_at, self.reservation_expires_at):
            if timestamp is not None and (
                not isinstance(timestamp, datetime)
                or timestamp.utcoffset() != timedelta(0)
            ):
                raise DomainError("invalid_time", "UTC timestamp required", 422)
        if self.reservation_expires_at is not None and (
            self.confirmed_at is None
            or self.reservation_expires_at <= self.confirmed_at
        ):
            raise DomainError(
                "invalid_reservation",
                "Reservation deadline must follow confirmation",
                422,
            )
        if not isinstance(self.payment_mode, PaymentMode) or not isinstance(
            self.payment_status, PaymentStatus
        ):
            raise DomainError("invalid_payment", "Invalid payment state", 422)
        if not isinstance(self.status, OrderStatus):
            raise DomainError("invalid_state", "Invalid order state", 422)
        if (self.payment_mode == PaymentMode.COD) != (
            self.payment_status == PaymentStatus.NOT_REQUIRED
        ):
            raise DomainError(
                "invalid_payment", "Payment mode and status disagree", 422
            )

    @property
    def total_paisa(self) -> int:
        return sum(item.quantity * item.unit_price_paisa for item in self.items)


@dataclass(frozen=True)
class Allocation:
    id: str
    statement_row_id: str
    order_id: str
    amount_paisa: int

    def __post_init__(self) -> None:
        for value in (self.id, self.statement_row_id, self.order_id):
            identifier(value)
        integer(self.amount_paisa, minimum=1)


@dataclass(frozen=True)
class Approval:
    id: str
    order_id: str
    approver_uid: str
    evidence_version: int
    order_version: int
    created_at: datetime
    kind: str = "dispatch"
    reason: str | None = None

    def __post_init__(self) -> None:
        for value in (self.id, self.order_id, self.approver_uid):
            identifier(value)
        integer(self.evidence_version)
        integer(self.order_version, minimum=1)
        if self.kind not in {"dispatch", "override"}:
            raise DomainError("invalid_approval", "Invalid approval kind", 422)
        if self.kind == "override":
            if (
                not isinstance(self.reason, str)
                or not self.reason.strip()
                or len(self.reason) > 1000
            ):
                raise DomainError(
                    "invalid_reason",
                    "A reason of at most 1000 characters is required",
                    422,
                )
        elif self.reason is not None:
            raise DomainError(
                "invalid_approval",
                "Dispatch approval cannot contain an override reason",
                422,
            )
        if not isinstance(
            self.created_at, datetime
        ) or self.created_at.utcoffset() != timedelta(0):
            raise DomainError("invalid_time", "UTC timestamp required", 422)


@dataclass(frozen=True)
class AuditInput:
    """Allowlisted request metadata; never free-form customer/model payloads."""

    actor_role: str
    execution: str
    request_hash: str | None

    def __post_init__(self) -> None:
        if self.actor_role not in {"owner", "staff"} or self.execution not in {
            "human",
            "agent",
        }:
            raise DomainError("invalid_audit", "Invalid audit input projection", 422)
        if self.request_hash is not None and (
            len(self.request_hash) != 64
            or any(c not in "0123456789abcdef" for c in self.request_hash)
        ):
            raise DomainError("invalid_audit", "Invalid request fingerprint", 422)


@dataclass(frozen=True)
class AuditOutput:
    """Only enums and versions from committed records, no money/contact/text."""

    record_kind: str
    record_version: int | None = None
    order_status: str | None = None
    payment_status: str | None = None
    job_status: str | None = None

    def __post_init__(self) -> None:
        if self.record_kind not in {"order", "product", "job", "record"}:
            raise DomainError("invalid_audit", "Invalid audit record kind", 422)
        if self.record_version is not None:
            integer(self.record_version, minimum=1)
        if (
            (
                self.order_status is not None
                and (
                    self.record_kind != "order"
                    or self.order_status not in {v.value for v in OrderStatus}
                )
            )
            or (
                self.payment_status is not None
                and (
                    self.record_kind != "order"
                    or self.payment_status not in {v.value for v in PaymentStatus}
                )
            )
            or (
                self.job_status is not None
                and (
                    self.record_kind != "job"
                    or self.job_status
                    not in {
                        "queued",
                        "running",
                        "waiting_human",
                        "succeeded",
                        "failed",
                        "cancelled",
                    }
                )
            )
        ):
            raise DomainError("invalid_audit", "Invalid audit output projection", 422)


@dataclass(frozen=True)
class AuditEvent:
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
    input_summary: AuditInput | None = None
    output_summary: AuditOutput | None = None

    def __post_init__(self) -> None:
        if (
            (self.input_summary is None) != (self.output_summary is None)
            or (
                self.input_summary is not None
                and not isinstance(self.input_summary, AuditInput)
            )
            or (
                self.output_summary is not None
                and not isinstance(self.output_summary, AuditOutput)
            )
        ):
            raise DomainError(
                "invalid_audit", "Typed input and output projections required", 422
            )
        for value in (self.id, self.actor_id, self.target_id):
            identifier(value)
        integer(self.sequence)
        for reference in (self.correlation_id, self.request_id, self.run_id):
            if reference is not None:
                identifier(reference)
        if (self.before_hash is None) != (self.after_hash is None):
            raise DomainError(
                "invalid_audit", "Both audit state hashes are required", 422
            )
        for value_hash in (self.before_hash, self.after_hash, self.input_hash):
            if value_hash is not None and (
                len(value_hash) != 64
                or any(c not in "0123456789abcdef" for c in value_hash)
            ):
                raise DomainError("invalid_audit", "Invalid audit state hash", 422)
        if (
            not self.action
            or len(self.action) > 100
            or not all(c in "abcdefghijklmnopqrstuvwxyz._" for c in self.action)
        ):
            raise DomainError("invalid_audit", "Invalid audit action", 422)
        if not isinstance(
            self.created_at, datetime
        ) or self.created_at.utcoffset() != timedelta(0):
            raise DomainError("invalid_time", "UTC timestamp required", 422)


@dataclass(frozen=True)
class Membership:
    id: str
    role: str | None
    version: int = 1

    def __post_init__(self) -> None:
        identifier(self.id)
        integer(self.version, minimum=1)
        if self.role not in {"owner", "staff", None}:
            raise DomainError("invalid_role", "Invalid membership role", 422)


@dataclass
class TenantData:
    """Transaction snapshot. Production storage must offer the same atomic semantics."""

    memberships: dict[str, Membership] = field(default_factory=dict)
    products: dict[str, Product] = field(default_factory=dict)
    advisory_requests: dict[str, AdvisoryRequest] = field(default_factory=dict)
    orders: dict[str, Order] = field(default_factory=dict)
    statement_amounts: dict[str, int] = field(default_factory=dict)
    allocations: dict[str, Allocation] = field(default_factory=dict)
    approvals: dict[str, Approval] = field(default_factory=dict)
    audit: tuple[AuditEvent, ...] = ()
    idempotency: dict[str, tuple[str, object]] = field(default_factory=dict)
    shipments: dict[str, dict[str, str | bool]] = field(default_factory=dict)
    statement_rows: dict[str, StatementRow] = field(default_factory=dict)
    statement_imports: dict[str, StatementImport] = field(default_factory=dict)
    payment_claims: dict[str, PaymentClaim] = field(default_factory=dict)
    payment_locks: dict[str, int] = field(default_factory=dict)
    outbox: dict[str, Job] = field(default_factory=dict)
    queue_size: int = 0
    rate_windows: dict[str, RateWindow] = field(default_factory=dict)
    reservation_settings: ReservationSettings | None = None
    conversations: dict[str, Conversation] = field(default_factory=dict)
    messages: dict[tuple[str, str], Message] = field(default_factory=dict)
    message_refs: dict[str, MessageRef] = field(default_factory=dict)
    evidence: dict[str, Evidence] = field(default_factory=dict)
    graph_nodes: dict[str, GraphNode] = field(default_factory=dict)
    graph_edges: dict[str, GraphEdge] = field(default_factory=dict)
    business_settings: BusinessSettings | None = None
    investigations: dict[str, Investigation] = field(default_factory=dict)
    drafts: dict[str, ClarificationDraft] = field(default_factory=dict)
    statement_proposals: dict[str, StatementProposal] = field(default_factory=dict)
    receipt_submissions: dict[str, ReceiptSubmission] = field(default_factory=dict)
    customers: dict[str, CustomerProfile] = field(default_factory=dict)
    privacy_policy: PrivacyPolicy | None = None
    erasure_requests: dict[str, ErasureRequest] = field(default_factory=dict)
    erasure_active: bool = False
    retention_plans: dict[str, RetentionPlan] = field(default_factory=dict)
    voice_assets: dict[str, VoiceAsset] = field(default_factory=dict)


@dataclass(frozen=True)
class ImportRowError:
    row: int
    code: str

    def __post_init__(self) -> None:
        integer(self.row, minimum=2)
        if (
            not self.code
            or len(self.code) > 64
            or not all(c in "abcdefghijklmnopqrstuvwxyz_" for c in self.code)
        ):
            raise DomainError("invalid_import_error", "Invalid row error", 422)


@dataclass(frozen=True)
class StatementRow:
    id: str
    reference_digest: str
    amount_paisa: int
    ts: datetime
    sender_last4: str | None
    source_import_id: str
    version: int = 1

    def __post_init__(self) -> None:
        identifier(self.id)
        identifier(self.source_import_id)
        if len(self.reference_digest) != 64 or any(
            c not in "0123456789abcdef" for c in self.reference_digest
        ):
            raise DomainError("invalid_reference", "Invalid reference digest", 422)
        integer(self.amount_paisa, minimum=1)
        integer(self.version, minimum=1)
        if self.id != self.reference_digest:
            raise DomainError(
                "invalid_reference",
                "Statement identifier and reference digest disagree",
                422,
            )
        if not isinstance(self.ts, datetime) or self.ts.utcoffset() != timedelta(0):
            raise DomainError("invalid_time", "UTC timestamp required", 422)
        if self.sender_last4 is not None and (
            len(self.sender_last4) != 4
            or any(c not in "0123456789" for c in self.sender_last4)
        ):
            raise DomainError("invalid_sender", "Invalid sender last four digits", 422)


@dataclass(frozen=True)
class StatementImport:
    id: str
    row_count: int
    imported_rows: int
    duplicate_rows: int
    row_errors: tuple[ImportRowError, ...]
    source: str = "csv"
    status: str = "confirmed"
    version: int = 1

    def __post_init__(self) -> None:
        identifier(self.id)
        for value in (self.row_count, self.imported_rows, self.duplicate_rows):
            integer(value)
        integer(self.version, minimum=1)
        if (
            self.source not in {"csv", "sms"}
            or self.status != "confirmed"
            or self.row_count > 100
        ):
            raise DomainError("invalid_import", "Invalid CSV import", 422)
        if (
            self.imported_rows + self.duplicate_rows + len(self.row_errors)
            != self.row_count
        ):
            raise DomainError("invalid_import", "Import counts disagree", 422)
