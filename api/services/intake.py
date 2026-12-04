"""Receipt attachment and extraction jobs; all targets are bound by backend code."""

from hashlib import sha256

from api.domain.backend import ReceiptSubmission
from api.domain.evidence import object_key
from api.domain.jobs import Job, JobKind
from api.domain.models import Actor, DomainError, PaymentMode, identifier
from api.repo.base import UnitOfWork
from api.services.commerce import CommerceService
from api.services.jobs import JobService
from api.services.payments import CLAIMABLE


class IntakeService(CommerceService):
    def __init__(self, jobs: JobService) -> None:
        super().__init__(jobs.repo, clock=jobs.clock, ids=jobs.ids)
        self.jobs = jobs

    def stage_receipt(
        self, uow: UnitOfWork, actor: Actor, oid: str, eid: str, expected_version: int
    ) -> Job:
        order = self._order(uow, oid, expected_version)
        receipt = uow.get_evidence(identifier(eid))
        if (
            receipt is None
            or receipt.status != "ready"
            or receipt.file_ref != object_key(actor.seller_id, eid)
        ):
            raise DomainError(
                "invalid_evidence", "Ready seller-scoped receipt required", 422
            )
        if order.status not in CLAIMABLE or order.payment_mode != PaymentMode.PREPAID:
            raise DomainError("invalid_state", "Order cannot accept payment evidence")
        identity = sha256(
            f"receipt:{oid}:{eid}:{expected_version}".encode()
        ).hexdigest()
        existing = uow.get_receipt_submission(identity)
        if existing is None:
            uow.put_receipt_submission(
                ReceiptSubmission(
                    identity, oid, eid, expected_version, self.clock.now()
                )
            )
        else:
            previous = uow.get_job(identity)
            if previous is not None:
                return previous
            raise DomainError("invalid_storage", "Receipt job requires review", 503)
        job = self.jobs.stage_job(
            uow, actor, identity, JobKind.EXTRACT_RECEIPT, identity, 1
        )
        self._audit(uow, actor, "receipt.submitted", identity)
        return job

    def submit(
        self, actor: Actor, key: str, oid: str, eid: str, expected_version: int
    ) -> Job:
        return self._mutate(
            actor,
            key,
            "receipts.submit:" + oid,
            [eid, expected_version],
            lambda uow: self.stage_receipt(uow, actor, oid, eid, expected_version),
        )
