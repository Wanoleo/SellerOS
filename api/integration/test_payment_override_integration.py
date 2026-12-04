from datetime import UTC, datetime
from uuid import uuid4

import pytest

from api.domain.jobs import JobKind, JobStatus
from api.domain.models import (
    Actor,
    DomainError,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    Role,
)
from api.domain.payments import (
    ClaimInput,
    ReconciliationContext,
    ReconciliationDecision,
)
from api.repo.base import Repository
from api.repo.local import emulator_repository
from api.repo.memory import MemoryRepository
from api.services.job_handlers import ReconcileClaimHandler
from api.services.jobs import JobService
from api.services.payments import PaymentService


class Clock:
    def now(self) -> datetime:
        return datetime(2026, 12, 1, 7, tzinfo=UTC)


class Match:
    def evaluate(self, context: ReconciliationContext) -> ReconciliationDecision:
        return ReconciliationDecision(PaymentStatus.VERIFIED, ("R1",))


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_override_cannot_bypass_merchant_record_or_dispatch_approval(
    storage: str,
) -> None:
    sid, clock = "test-" + uuid4().hex, Clock()
    repo: Repository
    if storage == "firestore":
        database = emulator_repository("demo-selleros-local")
        database.client.collection("sellers").document(sid).collection(
            "members"
        ).document("owner").set({"role": "owner"})
        repo = database
    else:
        memory = MemoryRepository()
        memory.seed_member(sid, "owner", Role.OWNER)
        repo = memory
    owner = Actor("owner", sid, Role.OWNER)
    payments = PaymentService(
        repo,
        clock=clock,
        reference_key=b"synthetic-reference-key-for-tests-only",
        reconciler=Match(),
        demo_enabled=True,
    )
    jobs = JobService(
        repo,
        clock=clock,
        handlers={JobKind.INVESTIGATE_CLAIM: ReconcileClaimHandler(payments)},
    )
    product = payments.create_product(owner, "p", "Synthetic box", 500000, 470000, 1)
    order = payments.confirm_order(
        owner, "order", "customer", [(product.id, 1)], PaymentMode.PREPAID
    )
    payments.record_claim(
        owner,
        "claim",
        order.id,
        order.version,
        ClaimInput("TXN-A1", 500000, clock.now(), "receipt", "a" * 64),
    )
    held = payments.get_order(owner, order.id)
    first = jobs.request_payment_override(
        owner, "first", held.id, held.version, "Review merchant records"
    )
    assert (
        jobs.request_payment_override(
            owner, "first", held.id, held.version, "Review merchant records"
        )
        == first
    )
    result = jobs.run_once(owner, first.id, "worker")
    assert result is not None and result.status == JobStatus.WAITING_HUMAN
    held = payments.get_order(owner, order.id)
    assert held.payment_status == PaymentStatus.UNVERIFIED
    with pytest.raises(DomainError):
        payments.approve_dispatch(owner, "denied", held.id, held.version)

    payments.import_statement_csv(
        owner, "csv", "txn_id,amount,timestamp\nTXN-A1,5000,2026-12-01T12:00:00+05:00\n"
    )
    second = jobs.request_payment_override(
        owner, "second", held.id, held.version, "New merchant statement is available"
    )
    assert jobs.run_once(owner, second.id, "worker") is not None
    ready = payments.get_order(owner, order.id)
    assert ready.status == OrderStatus.READY_FOR_APPROVAL
    assert ready.payment_status == PaymentStatus.VERIFIED
    with pytest.raises(DomainError):
        payments.dispatch_simulated(owner, "blocked", ready.id, ready.version)
    approved = payments.approve_dispatch(owner, "approve", ready.id, ready.version)
    approval = payments.get_dispatch_approval(owner, approved.id, approved.version)
    assert approval.kind == "dispatch" and approval.reason is None
    shipped = payments.dispatch_simulated(
        owner, "dispatch", approved.id, approved.version
    )
    assert shipped.status == OrderStatus.DISPATCHED
    with pytest.raises(DomainError):
        jobs.request_payment_override(
            owner, "shipped", shipped.id, shipped.version, "Review again"
        )
    assert repo.run(sid, lambda uow: len(uow.allocations_for_order(order.id))) == 1
