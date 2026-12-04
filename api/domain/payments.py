"""Claim data and the interface for the teammate-owned deterministic reconciler."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Protocol

from api.domain.models import (
    Allocation,
    DomainError,
    Order,
    PaymentStatus,
    StatementRow,
    identifier,
    integer,
)


def digest(value: str) -> str:
    if len(value) != 64 or any(c not in "0123456789abcdef" for c in value):
        raise DomainError("invalid_digest", "Invalid evidence/reference digest", 422)
    return value


@dataclass(frozen=True)
class ClaimInput:
    reference: str
    amount_paisa: int
    ts: datetime
    evidence_id: str
    evidence_sha256: str
    sender_last4: str | None = None
    advisory_hold: bool = False
    sender_confidence_bps: int | None = None
    sender_source: str = "reported"

    def __post_init__(self) -> None:
        integer(self.amount_paisa, minimum=1)
        identifier(self.evidence_id)
        digest(self.evidence_sha256)
        if not isinstance(self.ts, datetime) or self.ts.utcoffset() != timedelta(0):
            raise DomainError("invalid_time", "UTC claim timestamp required", 422)
        if self.sender_last4 is not None and (
            len(self.sender_last4) != 4
            or any(c not in "0123456789" for c in self.sender_last4)
        ):
            raise DomainError("invalid_sender", "Invalid sender last four digits", 422)
        if type(self.advisory_hold) is not bool:
            raise DomainError("invalid_claim", "Invalid advisory hold", 422)
        if self.sender_source not in {"reported", "human", "model"}:
            raise DomainError("invalid_sender", "Invalid sender provenance", 422)
        if self.sender_confidence_bps is not None:
            integer(self.sender_confidence_bps)
            if self.sender_confidence_bps > 10000 or self.sender_last4 is None:
                raise DomainError("invalid_sender", "Invalid sender confidence", 422)
        if (
            self.sender_source == "model"
            and self.sender_last4 is not None
            and self.sender_confidence_bps is None
        ):
            raise DomainError(
                "invalid_sender", "Model sender confidence is required", 422
            )


@dataclass(frozen=True)
class PaymentClaim:
    id: str
    order_id: str
    reference_digest: str
    amount_paisa: int
    ts: datetime
    evidence_id: str
    evidence_sha256: str
    sender_last4: str | None
    advisory_hold: bool
    evidence_version: int
    status: PaymentStatus = PaymentStatus.CLAIMED
    version: int = 1
    sender_confidence_bps: int | None = None
    sender_source: str = "reported"
    reviewed_from: str | None = None
    reviewed_by: str | None = None

    def __post_init__(self) -> None:
        if (self.reviewed_from is None) != (self.reviewed_by is None):
            raise DomainError("invalid_review", "Review provenance is incomplete", 422)
        if self.reviewed_from is not None and self.reviewed_by is not None:
            identifier(self.reviewed_from)
            identifier(self.reviewed_by)
            if self.reviewed_from == self.id or self.sender_source != "human":
                raise DomainError("invalid_review", "Invalid review provenance", 422)
        identifier(self.id)
        identifier(self.order_id)
        digest(self.reference_digest)
        ClaimInput(
            "persisted",
            self.amount_paisa,
            self.ts,
            self.evidence_id,
            self.evidence_sha256,
            self.sender_last4,
            self.advisory_hold,
            self.sender_confidence_bps,
            self.sender_source,
        )
        integer(self.version, minimum=1)
        integer(self.evidence_version, minimum=1)
        if not isinstance(self.status, PaymentStatus) or self.status not in {
            PaymentStatus.CLAIMED,
            PaymentStatus.UNVERIFIED,
            PaymentStatus.CONFLICT,
            PaymentStatus.REJECTED,
            PaymentStatus.VERIFIED,
        }:
            raise DomainError("invalid_claim", "Invalid claim status", 422)


@dataclass(frozen=True)
class ReconciliationContext:
    order: Order
    claim: PaymentClaim
    row: StatementRow | None
    related_claims: tuple[PaymentClaim, ...]
    allocations: tuple[Allocation, ...]


@dataclass(frozen=True)
class ReconciliationDecision:
    status: PaymentStatus
    rule_codes: tuple[str, ...]

    def __post_init__(self) -> None:
        if not isinstance(self.status, PaymentStatus) or self.status not in {
            PaymentStatus.VERIFIED,
            PaymentStatus.UNVERIFIED,
            PaymentStatus.CONFLICT,
            PaymentStatus.REJECTED,
        }:
            raise DomainError(
                "invalid_decision", "Invalid reconciliation decision", 503
            )
        if not self.rule_codes or any(
            code not in {f"R{i}" for i in range(1, 10)} for code in self.rule_codes
        ):
            raise DomainError(
                "invalid_decision", "Deterministic rule codes required", 503
            )
        if self.status == PaymentStatus.VERIFIED and "R1" not in self.rule_codes:
            raise DomainError(
                "invalid_decision", "Verification requires a matching rule", 503
            )


class DeterministicReconciler(Protocol):
    def evaluate(self, context: ReconciliationContext) -> ReconciliationDecision:
        """Pure code implementing R1-R9. No LLM, network, writes or side effects."""
        ...


def sender_eligible(claim: PaymentClaim) -> bool:
    return claim.sender_last4 is not None and (
        claim.sender_source == "human"
        or claim.sender_source == "model"
        and claim.sender_confidence_bps is not None
        and claim.sender_confidence_bps >= 9000
    )
