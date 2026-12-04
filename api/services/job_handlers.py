"""Reviewed handler adapters. No automatic registration or real network calls."""

from api.domain.jobs import Job, JobKind, JobOutcome, JobStatus
from api.domain.models import Actor, DomainError, PaymentStatus
from api.services.payments import PaymentService


class ReconcileClaimHandler:
    def __init__(self, payments: PaymentService) -> None:
        self.payments = payments

    def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome:
        if job.kind != JobKind.INVESTIGATE_CLAIM:
            raise DomainError("unsupported_job", "Unsupported job kind", 503)
        order = self.payments.reconcile_claim(
            actor, idempotency_key, job.target_id, job.target_version
        )
        return JobOutcome(
            JobStatus.SUCCEEDED
            if order.payment_status == PaymentStatus.VERIFIED
            else JobStatus.WAITING_HUMAN,
            order.id,
        )
