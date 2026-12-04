from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from uuid import uuid4

import pytest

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
from api.services.payments import PaymentService

KEY = b"synthetic-reference-key-for-tests-only"
TIME = datetime(2026, 12, 1, 7, tzinfo=UTC)
CSV = (
    "txn_id,amount,timestamp,sender_last4\nTXN-A1,5000,2026-12-01T12:00:00+05:00,1234\n"
)


class ScriptedMatch:
    """Synthetic deterministic adapter; not the real R1-R9 reconciler."""

    def evaluate(self, context: ReconciliationContext) -> ReconciliationDecision:
        return ReconciliationDecision(PaymentStatus.VERIFIED, ("R1", "R9"))


def environment(storage: str) -> tuple[PaymentService, Repository, Actor, str]:
    sid = "test-" + uuid4().hex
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
    actor = Actor("owner", sid, Role.OWNER)
    service = PaymentService(
        repo, reference_key=KEY, reconciler=ScriptedMatch(), demo_enabled=True
    )
    product = service.create_product(actor, "p", "Synthetic box", 500000, 470000, 3)
    service.import_statement_csv(actor, "csv", CSV)
    return service, repo, actor, product.id


def receipt(last4: str | None = "1234", sha: str = "a") -> ClaimInput:
    return ClaimInput(
        "TXN-A1",
        500000,
        TIME,
        "evidence-" + sha,
        sha * 64,
        last4,
        sender_source="human",
    )


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_payment_ledger_repository_parity(storage: str) -> None:
    service, repo, actor, pid = environment(storage)
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "c", order.id, order.version, receipt())
    paid = service.reconcile_claim(actor, "r", claim.id, claim.version)
    assert paid.payment_status == PaymentStatus.VERIFIED
    assert service.reconcile_claim(actor, "r", claim.id, claim.version) == paid
    allocations = repo.run(
        actor.seller_id, lambda uow: uow.allocations_for_order(order.id)
    )
    assert len(allocations) == 1 and allocations[0].amount_paisa == 500000
    approved = service.approve_dispatch(actor, "approve", order.id, paid.version)
    assert (
        service.dispatch_simulated(actor, "dispatch", order.id, approved.version).status
        == OrderStatus.DISPATCHED
    )


def test_firestore_claim_racing_verification_never_leaves_duplicate_approved() -> None:
    service, repo, actor, pid = environment("firestore")
    one = service.confirm_order(actor, "o1", "one", [(pid, 1)], PaymentMode.PREPAID)
    two = service.confirm_order(actor, "o2", "two", [(pid, 1)], PaymentMode.PREPAID)
    claim = service.record_claim(actor, "c1", one.id, one.version, receipt())

    def investigate() -> None:
        try:
            service.reconcile_claim(actor, "r", claim.id, claim.version)
        except DomainError as exc:
            assert exc.code in {"stale_version", "transaction_conflict"}

    def duplicate() -> None:
        service.record_claim(actor, "c2", two.id, two.version, receipt())

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(investigate), pool.submit(duplicate)]
        for future in futures:
            future.result(timeout=30)
    for oid in (one.id, two.id):
        held = service.get_order(actor, oid)
        assert held.status == OrderStatus.HELD
        assert held.payment_status == PaymentStatus.CONFLICT
        with pytest.raises(DomainError):
            service.approve_dispatch(actor, "approve-" + oid, oid, held.version)
    allocations = repo.run(
        actor.seller_id, lambda uow: uow.allocations_for_order(one.id)
    )
    assert len(allocations) <= 1


def test_firestore_sender_resolution_cannot_spend_row_twice() -> None:
    service, repo, actor, pid = environment("firestore")
    one = service.confirm_order(actor, "o1", "one", [(pid, 1)], PaymentMode.PREPAID)
    two = service.confirm_order(actor, "o2", "two", [(pid, 1)], PaymentMode.PREPAID)
    first = service.record_claim(actor, "c1", one.id, one.version, receipt(None))
    service.record_claim(actor, "c2", two.id, two.version, receipt(None))
    current = service.get_order(actor, two.id)
    proof = service.record_claim(
        actor, "proof", two.id, current.version, receipt("1234", "b")
    )
    paid = service.reconcile_claim(actor, "r1", proof.id, proof.version)
    assert paid.payment_status == PaymentStatus.VERIFIED
    loser = repo.run(actor.seller_id, lambda uow: uow.get_claim(first.id))
    assert loser is not None
    service.reconcile_claim(actor, "r2", loser.id, loser.version)
    assert service.get_order(actor, two.id).payment_status == PaymentStatus.VERIFIED
    assert service.get_order(actor, one.id).payment_status == PaymentStatus.CONFLICT
    allocations = repo.run(
        actor.seller_id, lambda uow: uow.allocations_for_order(two.id)
    )
    assert len(allocations) == 1
