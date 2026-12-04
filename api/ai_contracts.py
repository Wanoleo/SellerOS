"""Validated AI handoff. Models extract fields; backend owns all decisions."""

from datetime import datetime
from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator

from api.domain.jobs import Job, JobKind, JobOutcome, JobStatus
from api.domain.models import Actor, DomainError
from api.domain.payments import ClaimInput, PaymentClaim
from api.receipt_observations import ReceiptObservations
from api.security.sealed_text import SealedTextVault
from api.services.evidence import EvidenceService
from api.services.payments import PaymentService
from api.services.statement_csv import parse_time


class ReceiptExtraction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reference: str = Field(min_length=1, max_length=128)
    observations: ReceiptObservations | None = None
    amount_paisa: StrictInt = Field(ge=1, le=9_007_199_254_740_991)
    timestamp: datetime
    sender_last4: str | None = Field(default=None, pattern=r"^[0-9]{4}$")
    confidence_bps: dict[
        Literal["reference", "amount", "timestamp", "sender"], StrictInt
    ]
    advisory_signals: list[
        Literal[
            "low_confidence",
            "visual_inconsistency",
            "metadata_anomaly",
            "possible_instruction_text",
        ]
    ] = Field(default_factory=list, max_length=4)

    @model_validator(mode="after")
    def confidence(self) -> ReceiptExtraction:
        if not {"reference", "amount", "timestamp"} <= self.confidence_bps.keys():
            raise ValueError("Required field confidences are missing")
        if self.sender_last4 is not None and "sender" not in self.confidence_bps:
            raise ValueError("Sender evidence requires its field confidence")
        if any(not 0 <= value <= 10000 for value in self.confidence_bps.values()):
            raise ValueError("Invalid confidence")
        parse_time(self.timestamp.isoformat())
        return self


class ReceiptExtractor(Protocol):
    def extract(self, sanitized_png: bytes) -> ReceiptExtraction:
        """Bounded external call owned by the AI implementation; no database writes."""
        ...


def ingest_extraction(
    payments: PaymentService,
    evidence: EvidenceService,
    actor: Actor,
    key: str,
    order_id: str,
    expected_version: int,
    evidence_id: str,
    extraction: ReceiptExtraction,
    submission_id: str | None = None,
    observations_sealed: str | None = None,
) -> PaymentClaim:
    record = evidence.get_evidence(actor, evidence_id)
    if record.status != "ready":
        raise DomainError("evidence_pending", "Receipt upload is not ready", 409)
    advisory = (
        record.metadata_anomaly
        or bool(extraction.advisory_signals)
        or min(extraction.confidence_bps.values()) < 9000
        or (
            extraction.observations is not None
            and extraction.observations.needs_review()
        )
    )
    data = ClaimInput(
        extraction.reference,
        extraction.amount_paisa,
        parse_time(extraction.timestamp.isoformat()),
        evidence_id,
        record.sha256,
        extraction.sender_last4,
        advisory,
        extraction.confidence_bps.get("sender")
        if extraction.sender_last4 is not None
        else None,
        "model",
    )
    return payments.record_claim(
        actor,
        key,
        order_id,
        expected_version,
        data,
        require_stored_evidence=True,
        submission_id=submission_id,
        observations_sealed=observations_sealed,
    )


class ExtractReceiptHandler:
    def __init__(
        self,
        payments: PaymentService,
        evidence: EvidenceService,
        extractor: ReceiptExtractor,
        *,
        observation_vault: SealedTextVault | None = None,
    ) -> None:
        self.payments, self.evidence, self.extractor = payments, evidence, extractor
        self.observation_vault = observation_vault

    def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome:
        if job.kind != JobKind.EXTRACT_RECEIPT:
            raise DomainError("unsupported_job", "Receipt extraction job required", 503)
        submission = self.payments._read(
            actor, lambda uow: uow.get_receipt_submission(job.target_id)
        )
        if submission is None:
            raise DomainError("not_found", "Receipt submission not found", 404)
        if submission.claim_id is not None:
            return JobOutcome(JobStatus.SUCCEEDED, submission.claim_id)
        # All object IO and model work is outside retryable DB transactions.
        order = self.payments.get_order(actor, submission.order_id)
        if order.version != submission.expected_order_version:
            raise DomainError("stale_version", "Order changed before extraction", 409)
        png = self.evidence.get_content(actor, submission.evidence_id)
        extracted = self.extractor.extract(png)
        if not isinstance(extracted, ReceiptExtraction):
            raise DomainError(
                "invalid_extraction", "Typed receipt extraction required", 503
            )
        sealed = None
        if extracted.observations is not None:
            if self.observation_vault is None:
                raise DomainError(
                    "observations_unavailable",
                    "Encrypted receipt review is not configured",
                    503,
                )
            sealed = self.observation_vault.seal(
                actor.seller_id,
                submission.id,
                "receipt-observations",
                extracted.observations.model_dump_json(),
            )
        claim = ingest_extraction(
            self.payments,
            self.evidence,
            actor,
            idempotency_key,
            submission.order_id,
            submission.expected_order_version,
            submission.evidence_id,
            extracted,
            submission.id,
            sealed,
        )
        return JobOutcome(JobStatus.SUCCEEDED, claim.id)
