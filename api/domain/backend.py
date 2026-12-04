"""Backend records shared by deterministic services and typed AI adapters."""

from dataclasses import dataclass
from datetime import datetime

from api.domain.messages import validate_text
from api.domain.models import DomainError, StatementRow, identifier, integer
from api.domain.reservations import utc


@dataclass(frozen=True)
class BusinessSettings:
    id: str = "business"
    version: int = 1
    language: str = "en"
    match_window_seconds: int = 86400
    max_discount_bps: int = 0
    phash_distance: int = 4
    restock_days: int = 7
    dispatch_approval_role: str = "owner_or_staff"
    outbound_approval_role: str = "owner_or_staff"

    def __post_init__(self) -> None:
        if self.id != "business" or self.language not in {"en", "ur", "roman_ur"}:
            raise DomainError("invalid_settings", "Invalid business settings", 422)
        integer(self.version, minimum=1)
        if self.dispatch_approval_role not in {
            "owner_or_staff",
            "owner_only",
        } or self.outbound_approval_role not in {"owner_or_staff", "owner_only"}:
            raise DomainError(
                "invalid_settings", "Human approval policy is required", 422
            )
        for value, minimum, maximum in (
            (self.match_window_seconds, 60, 86400),
            (self.max_discount_bps, 0, 10000),
            (self.phash_distance, 0, 8),
            (self.restock_days, 1, 30),
        ):
            integer(value, minimum=minimum)
            if value > maximum:
                raise DomainError("invalid_settings", "Setting exceeds safe bound", 422)


@dataclass(frozen=True)
class ReceiptSubmission:
    id: str
    order_id: str
    evidence_id: str
    expected_order_version: int
    ts: datetime
    claim_id: str | None = None
    version: int = 1
    observations_sealed: str | None = None

    def __post_init__(self) -> None:
        for value in (self.id, self.order_id, self.evidence_id):
            identifier(value)
        integer(self.expected_order_version, minimum=1)
        integer(self.version, minimum=1)
        if self.observations_sealed is not None and (
            self.version != 2
            or not isinstance(self.observations_sealed, str)
            or not 1 <= len(self.observations_sealed) <= 32000
        ):
            raise DomainError(
                "invalid_submission", "Bound encrypted observations required", 422
            )
        utc(self.ts)
        if self.claim_id is not None:
            identifier(self.claim_id)
        if self.version != (2 if self.claim_id is not None else 1):
            raise DomainError("invalid_submission", "Invalid receipt submission", 422)


def check_submission_update(
    old: ReceiptSubmission | None, new: ReceiptSubmission
) -> None:
    if old is None:
        valid = new.version == 1 and new.claim_id is None
    else:
        valid = (
            old.version == 1
            and new.version == 2
            and old.claim_id is None
            and new.claim_id is not None
            and (
                old.id,
                old.order_id,
                old.evidence_id,
                old.expected_order_version,
                old.ts,
            )
            == (
                new.id,
                new.order_id,
                new.evidence_id,
                new.expected_order_version,
                new.ts,
            )
        )
    if not valid:
        raise DomainError(
            "invalid_submission",
            "Receipt submission is immutable after extraction",
            409,
        )


@dataclass(frozen=True)
class Investigation:
    id: str
    claim_id: str
    order_id: str
    evidence_version: int
    status: str
    rule_codes: tuple[str, ...]
    explanations: tuple[str, ...]
    ts: datetime

    def __post_init__(self) -> None:
        for value in (self.id, self.claim_id, self.order_id):
            identifier(value)
        utc(self.ts)
        integer(self.evidence_version, minimum=1)
        if self.status not in {"VERIFIED", "UNVERIFIED", "CONFLICT", "REJECTED"}:
            raise DomainError("invalid_finding", "Invalid investigation status", 422)
        if not self.rule_codes or any(
            code not in {f"R{i}" for i in range(1, 10)} for code in self.rule_codes
        ):
            raise DomainError("invalid_finding", "Invalid investigation rules", 422)
        if len(self.explanations) > 12 or any(
            len(text) > 400 for text in self.explanations
        ):
            raise DomainError(
                "invalid_finding", "Bounded factual explanations required", 422
            )


@dataclass(frozen=True)
class ClarificationDraft:
    id: str
    order_id: str
    evidence_version: int
    language: str
    text: str
    ts: datetime
    status: str = "pending"
    version: int = 1
    approver_uid: str | None = None
    sent_at: datetime | None = None
    simulated: bool = True
    provider_id: str | None = None

    def __post_init__(self) -> None:
        identifier(self.id)
        identifier(self.order_id)
        integer(self.evidence_version, minimum=1)
        integer(self.version, minimum=1)
        utc(self.ts)
        validate_text(self.text)
        if self.provider_id is not None:
            identifier(self.provider_id)
            if self.status != "sent":
                raise DomainError(
                    "invalid_draft", "Pending draft cannot have a delivery receipt", 422
                )
        if (
            self.language not in {"en", "ur", "roman_ur"}
            or self.status not in {"pending", "sent"}
            or self.simulated is not True
        ):
            raise DomainError("invalid_draft", "Invalid simulated draft", 422)
        if self.status == "sent":
            if self.approver_uid is None or self.sent_at is None:
                raise DomainError("invalid_draft", "Human approval required", 422)
            identifier(self.approver_uid)
            utc(self.sent_at)
        elif self.approver_uid is not None or self.sent_at is not None:
            raise DomainError("invalid_draft", "Pending draft cannot be sent", 422)


@dataclass(frozen=True)
class StatementProposal:
    id: str
    rows: tuple[StatementRow, ...]
    ts: datetime
    version: int = 1
    status: str = "pending_confirm"

    def __post_init__(self) -> None:
        identifier(self.id)
        utc(self.ts)
        integer(self.version, minimum=1)
        if not 1 <= len(self.rows) <= 10 or self.status not in {
            "pending_confirm",
            "confirmed",
        }:
            raise DomainError(
                "invalid_proposal", "Invalid merchant statement proposal", 422
            )
        if len({row.id for row in self.rows}) != len(self.rows) or any(
            row.source_import_id != self.id for row in self.rows
        ):
            raise DomainError(
                "invalid_proposal", "Proposal rows must be unique and scoped", 422
            )
