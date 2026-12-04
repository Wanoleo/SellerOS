from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier
from uuid import uuid4

import pytest

from api.domain.models import Actor, DomainError, OrderStatus, PaymentMode, Role
from api.domain.payments import ClaimInput
from api.repo.base import Repository
from api.repo.firestore import FirestoreRepository
from api.repo.local import emulator_repository
from api.repo.memory import MemoryRepository
from api.services.payments import PaymentService


class Clock:
    def __init__(self) -> None:
        self.value = datetime(2026, 12, 1, 7, tzinfo=UTC)

    def now(self) -> datetime:
        return self.value


def environment(storage: str) -> tuple[PaymentService, Actor, Clock, str]:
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
    service = PaymentService(
        repo, clock=clock, reference_key=b"synthetic-reference-key-for-tests-only"
    )
    product = service.create_product(owner, "p", "Synthetic box", 500000, 470000, 3)
    return service, owner, clock, product.id


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_expiry_persists_policy_and_releases_only_due_reservations(
    storage: str,
) -> None:
    service, owner, clock, pid = environment(storage)
    legacy = service.confirm_order(
        owner, "legacy", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    policy = service.set_reservation_ttl(owner, "settings", 1, 60)
    order = service.confirm_order(
        owner, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    cod = service.confirm_order(owner, "cod", "customer", [(pid, 1)], PaymentMode.COD)
    assert service.due_expirations(owner) == []
    repo = service.repo
    if isinstance(repo, FirestoreRepository):
        repo = FirestoreRepository(repo.client)
    restarted = PaymentService(repo, clock=clock)
    assert restarted.get_reservation_settings(owner) == policy
    clock.value += timedelta(seconds=60)
    due = restarted.due_expirations(owner)
    assert [item.id for item in due] == [order.id]
    expired = restarted.expire_due_orders(owner)
    assert len(expired) == 1 and expired[0].status == OrderStatus.EXPIRED
    assert restarted.expire_due_orders(owner) == []
    assert restarted.get_order(owner, legacy.id).status == OrderStatus.CONFIRMED
    assert restarted.get_order(owner, cod.id).status == OrderStatus.READY_FOR_APPROVAL
    product = restarted.list_products(owner)[0]
    assert product.stock == 3 and product.reserved == 2
    assert (
        sum(event.action == "order.expired" for event in restarted.list_audit(owner))
        == 1
    )
    with pytest.raises(DomainError):
        restarted.due_expirations(
            Actor(owner.uid, "other-" + owner.seller_id, Role.OWNER)
        )


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_claim_expiry_race_preserves_stock_and_claim_consistency(storage: str) -> None:
    service, owner, clock, pid = environment(storage)
    service.set_reservation_ttl(owner, "settings", 1, 60)
    order = service.confirm_order(
        owner, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    clock.value += timedelta(seconds=60)
    barrier = Barrier(2)

    def attempt(claim: bool) -> bool:
        barrier.wait()
        try:
            if claim:
                service.record_claim(
                    owner,
                    "claim",
                    order.id,
                    order.version,
                    ClaimInput("TXN-A1", 500000, clock.now(), "receipt", "a" * 64),
                )
            else:
                service.expire_order(owner, "expiry", order.id, order.version)
            return True
        except DomainError as exc:
            assert exc.code in {
                "stale_version",
                "reservation_protected",
                "transaction_conflict",
            }
            return False

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sum(pool.map(attempt, (True, False))) == 1
    final = service.get_order(owner, order.id)
    assert final.status in {OrderStatus.HELD, OrderStatus.EXPIRED}
    product = service.list_products(owner)[0]
    assert product.stock == 3
    assert product.reserved == (1 if final.status == OrderStatus.HELD else 0)
    assert final.reservation_expires_at is None
    assert service.due_expirations(owner) == []
