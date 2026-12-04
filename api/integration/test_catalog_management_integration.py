from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import pytest

from api.domain.models import Actor, DomainError, PaymentMode, Role
from api.repo.base import Repository
from api.repo.local import emulator_repository
from api.repo.memory import MemoryRepository
from api.services.commerce import CommerceService


def environment(storage: str) -> tuple[CommerceService, Actor]:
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
    return CommerceService(repo), Actor("owner", sid, Role.OWNER)


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_catalog_update_archive_restore_repository_parity(storage: str) -> None:
    service, owner = environment(storage)
    product = service.create_product(owner, "p", "Synthetic box", 500000, 470000, 3, 2)
    updated = service.update_product(
        owner, "update", product.id, 1, "Updated box", 600000, 550000, 5, 2
    )
    assert (
        service.update_product(
            owner, "update", product.id, 1, "Updated box", 600000, 550000, 5, 2
        )
        == updated
    )
    archived = service.archive_product(owner, "archive", product.id, updated.version)
    assert CommerceService(service.repo).get_product(owner, product.id).archived
    with pytest.raises(DomainError):
        service.confirm_order(
            owner, "blocked", "customer", [(product.id, 1)], PaymentMode.PREPAID
        )
    restored = service.update_product(
        owner,
        "restore",
        product.id,
        archived.version,
        "Restored box",
        600000,
        550000,
        5,
        2,
        archived=False,
    )
    order = service.confirm_order(
        owner, "order", "customer", [(product.id, 1)], PaymentMode.PREPAID
    )
    assert order.total_paisa == 600000
    current = service.get_product(owner, product.id)
    assert current.version == restored.version + 1 and current.reserved == 1
    with pytest.raises(DomainError):
        service.archive_product(owner, "reserved", product.id, current.version)
    with pytest.raises(DomainError):
        service.get_product(
            Actor(owner.uid, "other-" + owner.seller_id, Role.OWNER), product.id
        )


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_product_archiving_races_stock_reservation_safely(storage: str) -> None:
    service, owner = environment(storage)
    product = service.create_product(owner, "p", "Synthetic box", 500000, 470000, 1)
    barrier = Barrier(2)

    def attempt(archive: bool) -> bool:
        barrier.wait()
        try:
            if archive:
                service.archive_product(owner, "archive", product.id, 1)
            else:
                service.confirm_order(
                    owner, "order", "customer", [(product.id, 1)], PaymentMode.PREPAID
                )
            return True
        except DomainError as error:
            assert error.code in {"stale_version", "not_found", "transaction_conflict"}
            return False

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sum(pool.map(attempt, (True, False))) == 1
    final = service.get_product(owner, product.id)
    assert (final.archived, final.reserved) in {(True, 0), (False, 1)}
    assert final.stock == 1
