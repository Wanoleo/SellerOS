from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest

from api.domain.jobs import JobFence
from api.domain.models import Actor, DomainError, PaymentMode, Product, Role
from api.repo.memory import MemoryRepository
from api.services.commerce import CommerceService
from api.services.execution import current_fence


def setup() -> tuple[CommerceService, MemoryRepository, Actor, Product]:
    repo = MemoryRepository()
    repo.seed_member("seller", "owner", Role.OWNER)
    repo.seed_member("seller", "staff", Role.STAFF)
    owner = Actor("owner", "seller", Role.OWNER)
    service = CommerceService(repo)
    product = service.create_product(
        owner, "create", "Synthetic box", 500000, 470000, 3
    )
    return service, repo, owner, product


def test_product_update_preserves_reserved_stock_and_existing_order_prices() -> None:
    service, _, owner, product = setup()
    order = service.confirm_order(
        owner, "order", "customer", [(product.id, 1)], PaymentMode.PREPAID
    )
    current = service.get_product(owner, product.id)
    changed = service.update_product(
        owner,
        "update",
        product.id,
        current.version,
        "Updated box",
        600000,
        550000,
        4,
        3,
        archived=False,
    )
    assert changed.reserved == 1 and changed.stock == 4
    assert changed.low_stock_threshold == 3 and changed.version == current.version + 1
    assert service.get_order(owner, order.id).total_paisa == 500000
    assert (
        service.update_product(
            owner,
            "update",
            product.id,
            current.version,
            "Updated box",
            600000,
            550000,
            4,
            3,
            archived=False,
        )
        == changed
    )
    with pytest.raises(DomainError) as stale:
        service.update_product(
            owner,
            "other",
            product.id,
            current.version,
            "Updated box",
            600000,
            550000,
            4,
            3,
        )
    assert stale.value.code == "stale_version"


def test_reserved_product_cannot_be_archived_or_stock_reduced_below_reservations() -> (
    None
):
    service, repo, owner, product = setup()
    service.confirm_order(
        owner, "order", "customer", [(product.id, 2)], PaymentMode.PREPAID
    )
    current = service.get_product(owner, product.id)
    with repo.transaction("seller") as data:
        audit, replays = data.audit, dict(data.idempotency)
    with pytest.raises(DomainError):
        service.update_product(
            owner, "update", product.id, current.version, "Box", 500000, 470000, 1, 3
        )
    with pytest.raises(DomainError) as reserved:
        service.archive_product(owner, "archive", product.id, current.version)
    assert reserved.value.code == "reservation_exists"
    with repo.transaction("seller") as data:
        assert data.audit == audit and data.idempotency == replays
        assert data.products[product.id] == current


def test_archive_is_replayed_and_restore_requires_explicit_owner_update() -> None:
    service, repo, owner, product = setup()
    archived = service.archive_product(owner, "archive", product.id, product.version)
    assert archived.archived and archived.stock == 3
    assert (
        service.archive_product(owner, "archive", product.id, product.version)
        == archived
    )
    with pytest.raises(DomainError) as blocked:
        service.confirm_order(
            owner, "order", "customer", [(product.id, 1)], PaymentMode.PREPAID
        )
    assert blocked.value.status == 404
    assert service.list_products(owner)[0].archived
    restored = service.update_product(
        owner,
        "restore",
        product.id,
        archived.version,
        "Restored box",
        500000,
        470000,
        3,
        2,
        archived=False,
    )
    assert not restored.archived
    assert (
        service.confirm_order(
            owner, "order", "customer", [(product.id, 1)], PaymentMode.PREPAID
        ).total_paisa
        == 500000
    )
    with repo.transaction("seller") as data:
        assert sum(event.action == "product.archived" for event in data.audit) == 1
        assert sum(event.action == "product.restored" for event in data.audit) == 1


def test_product_writes_require_owner_human_and_current_membership() -> None:
    service, _, owner, product = setup()
    for actor in (
        Actor("staff", "seller", Role.STAFF),
        Actor("staff", "seller", Role.OWNER),
        Actor("owner", "other", Role.OWNER),
    ):
        with pytest.raises(DomainError) as denied:
            service.update_product(
                actor, "update", product.id, 1, "Box", 500000, 470000, 3, 2
            )
        assert denied.value.status in (403, 404)
        with pytest.raises(DomainError):
            service.archive_product(actor, "archive", product.id, 1)
    token = current_fence.set(JobFence("seller", "job", "lease"))
    try:
        with pytest.raises(DomainError) as human:
            service.archive_product(owner, "archive", product.id, 1)
        assert human.value.code == "human_required"
    finally:
        current_fence.reset(token)


def test_product_stock_update_and_reservation_race_preserves_inventory() -> None:
    service, _, owner, product = setup()
    barrier = Barrier(2)

    def attempt(update: bool) -> bool:
        barrier.wait()
        try:
            if update:
                service.update_product(
                    owner, "update", product.id, 1, "Box", 500000, 470000, 0, 2
                )
            else:
                service.confirm_order(
                    owner, "order", "customer", [(product.id, 1)], PaymentMode.PREPAID
                )
            return True
        except DomainError as error:
            assert error.code in {"stale_version", "insufficient_stock"}
            return False

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sum(pool.map(attempt, (True, False))) == 1
    final = service.get_product(owner, product.id)
    assert 0 <= final.reserved <= final.stock


@pytest.mark.parametrize("threshold", [True, -1, 1.5, 3.0])
def test_product_low_stock_threshold_is_strict(threshold: object) -> None:
    service, _, owner, _ = setup()
    with pytest.raises(DomainError) as error:
        service.create_product(owner, "bad", "Box", 100, 90, 3, threshold)  # type: ignore[arg-type]
    assert error.value.status == 422


def test_legacy_product_storage_and_original_idempotency_hash_remain_valid() -> None:
    from api.repo.codec import decode, encode

    repo = MemoryRepository()
    repo.seed_member("seller", "owner", Role.OWNER)
    owner = Actor("owner", "seller", Role.OWNER)
    raw = encode(Product("legacy-product", "Legacy", 100, 90, 3))
    raw.pop("low_stock_threshold")
    raw.pop("archived")
    original = decode(Product, raw)
    with repo.transaction("seller") as data:
        data.products[original.id] = original
        # Persisted key and request digest from the pre-threshold create contract.
        data.idempotency[
            "7a26e08308361dd32ae81d4d6e189e2eff1d6c295e7f50e74c079ab26cffc37a"
        ] = (
            "cf0292900f1a60b20d71d54c416e940b78742a42578a057b32af041e27e30534",
            original,
        )
    service = CommerceService(repo)
    assert service.create_product(owner, "legacy", "Legacy", 100, 90, 3) == original
    assert original.low_stock_threshold == 3 and original.archived is False
    with pytest.raises(DomainError) as changed:
        service.create_product(owner, "legacy", "Legacy", 100, 90, 3, 4)
    assert changed.value.code == "idempotency_conflict"
    with pytest.raises(DomainError) as invalid:
        service.create_product(owner, "legacy", "Legacy", 100, 90, 3, 3.0)  # type: ignore[arg-type]
    assert invalid.value.status == 422
    assert service.list_audit(owner) == []


def test_available_stock_and_low_stock_flags_are_computed_in_backend() -> None:
    from api.http import product_response
    from api.schemas import ProductView

    product = Product(
        "product", "Synthetic box", 100, 90, 5, reserved=2, low_stock_threshold=3
    )
    result = ProductView.model_validate(product_response(product))
    assert result.available_stock == 3 and result.low_stock is True
    archived = Product("archived", "Synthetic old box", 100, 90, 0, archived=True)
    assert product_response(archived)["low_stock"] is False
