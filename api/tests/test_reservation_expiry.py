from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest

from api.domain.models import Actor, DomainError, OrderStatus, PaymentMode, Role
from api.domain.payments import ClaimInput
from api.repo.memory import MemoryRepository
from api.services.payments import PaymentService


class Clock:
    def __init__(self) -> None:
        self.value = datetime(2026, 12, 1, 7, tzinfo=UTC)

    def now(self) -> datetime:
        return self.value


def setup() -> tuple[PaymentService, MemoryRepository, Actor, Clock, str]:
    repo, clock = MemoryRepository(), Clock()
    repo.seed_member("seller", "owner", Role.OWNER)
    repo.seed_member("seller", "staff", Role.STAFF)
    owner = Actor("owner", "seller", Role.OWNER)
    service = PaymentService(
        repo, clock=clock, reference_key=b"synthetic-reference-key-for-tests-only"
    )
    product = service.create_product(owner, "p", "Synthetic box", 500000, 470000, 3)
    return service, repo, owner, clock, product.id


def test_owner_policy_is_versioned_idempotent_and_opt_in() -> None:
    service, _, owner, _, _ = setup()
    default = service.get_reservation_settings(owner)
    assert default.reservation_ttl_seconds is None
    policy = service.set_reservation_ttl(owner, "settings", default.version, 60)
    assert policy.version == default.version + 1
    assert service.set_reservation_ttl(owner, "settings", default.version, 60) == policy
    with pytest.raises(DomainError) as stale:
        service.set_reservation_ttl(owner, "stale", default.version, 120)
    assert stale.value.code == "stale_version"
    for actor in (
        Actor("staff", "seller", Role.STAFF),
        Actor("staff", "seller", Role.OWNER),
    ):
        with pytest.raises(DomainError):
            service.set_reservation_ttl(actor, "deny", policy.version, 60)


@pytest.mark.parametrize("ttl", [True, 1.5, 0, 59, 604801])
def test_ttl_validation_is_strict(ttl: object) -> None:
    service, _, owner, _, _ = setup()
    with pytest.raises(DomainError):
        service.set_reservation_ttl(owner, "settings", 1, ttl)  # type: ignore[arg-type]


def test_expiry_releases_stock_once_and_never_accepts_a_future_deadline() -> None:
    service, repo, owner, clock, pid = setup()
    service.set_reservation_ttl(owner, "settings", 1, 60)
    order = service.confirm_order(
        owner, "order", "customer", [(pid, 2)], PaymentMode.PREPAID
    )
    assert order.confirmed_at == clock.now()
    assert order.reservation_expires_at == clock.now() + timedelta(seconds=60)
    with pytest.raises(DomainError) as early:
        service.expire_order(owner, "expiry", order.id, order.version)
    assert early.value.code == "reservation_not_due"
    clock.value += timedelta(seconds=60)
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(
            pool.map(
                lambda _: service.expire_order(
                    owner, "expiry", order.id, order.version
                ),
                range(20),
            )
        )
    assert all(result == results[0] for result in results)
    assert results[0].status == OrderStatus.EXPIRED
    assert results[0].reservation_expires_at is None
    product = service.list_products(owner)[0]
    assert product.stock == 3 and product.reserved == 0
    with repo.transaction("seller") as data:
        assert sum(event.action == "order.expired" for event in data.audit) == 1
    with pytest.raises(DomainError):
        service.expire_order(owner, "different", order.id, order.version)


def test_claim_cancels_expiry_and_cod_and_default_policy_do_not_expire() -> None:
    service, _, owner, clock, pid = setup()
    legacy = service.confirm_order(
        owner, "no-policy", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    assert legacy.reservation_expires_at is None
    service.set_reservation_ttl(owner, "settings", 1, 60)
    cod = service.confirm_order(owner, "cod", "customer", [(pid, 1)], PaymentMode.COD)
    assert cod.reservation_expires_at is None
    order = service.confirm_order(
        owner, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    service.record_claim(
        owner,
        "claim",
        order.id,
        order.version,
        ClaimInput("TXN-A1", 500000, clock.now(), "receipt", "a" * 64),
    )
    assert service.get_order(owner, order.id).reservation_expires_at is None
    clock.value += timedelta(days=1)
    assert service.due_expirations(owner) == []
    assert service.expire_due_orders(owner) == []


def test_expiry_batch_is_bounded_and_new_policy_does_not_rewrite_orders() -> None:
    service, _, owner, clock, pid = setup()
    service.set_reservation_ttl(owner, "settings", 1, 60)
    orders = [
        service.confirm_order(
            owner, f"o{i}", "customer", [(pid, 1)], PaymentMode.PREPAID
        )
        for i in range(3)
    ]
    service.set_reservation_ttl(owner, "disable", 2, None)
    clock.value += timedelta(seconds=60)
    assert len(service.due_expirations(owner, limit=2)) == 2
    assert len(service.expire_due_orders(owner, limit=2)) == 2
    assert len(service.expire_due_orders(owner)) == 1
    assert service.expire_due_orders(owner) == []
    assert all(
        service.get_order(owner, order.id).status == OrderStatus.EXPIRED
        for order in orders
    )
    assert service.list_products(owner)[0].reserved == 0


def test_release_failure_rolls_back_every_product_and_order() -> None:
    service, repo, owner, clock, pid = setup()
    other = service.create_product(owner, "p2", "Synthetic item", 100, 90, 1)
    service.set_reservation_ttl(owner, "settings", 1, 60)
    order = service.confirm_order(
        owner, "o", "customer", [(pid, 1), (other.id, 1)], PaymentMode.PREPAID
    )
    with repo.transaction("seller") as data:
        data.products[other.id] = replace(data.products[other.id], reserved=0)
        before_audit, before_replays = data.audit, dict(data.idempotency)
    clock.value += timedelta(seconds=60)
    with pytest.raises(DomainError):
        service.expire_order(owner, "expiry", order.id, order.version)
    with repo.transaction("seller") as data:
        assert data.products[pid].reserved == 1
        assert data.orders[order.id] == order
        assert data.audit == before_audit and data.idempotency == before_replays


def test_expiry_cannot_use_another_tenant_or_ignore_allocations() -> None:
    from api.domain.models import Allocation

    service, repo, owner, clock, pid = setup()
    service.set_reservation_ttl(owner, "settings", 1, 60)
    order = service.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    clock.value += timedelta(seconds=60)
    with pytest.raises(DomainError) as denied:
        service.expire_order(
            Actor("owner", "other", Role.OWNER), "expiry", order.id, order.version
        )
    assert denied.value.status == 404
    with repo.transaction("seller") as data:
        data.allocations["row"] = Allocation("row", "row", order.id, 500000)
    with pytest.raises(DomainError) as protected:
        service.expire_order(owner, "expiry", order.id, order.version)
    assert protected.value.code == "reservation_protected"


def test_claim_and_expiry_race_never_release_a_held_reservation() -> None:
    from threading import Barrier

    service, _, owner, clock, pid = setup()
    service.set_reservation_ttl(owner, "settings", 1, 60)
    order = service.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    clock.value += timedelta(seconds=60)
    barrier = Barrier(2)

    def race(claim: bool) -> bool:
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
        except DomainError as error:
            assert error.code in {"stale_version", "reservation_protected"}
            return False

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(race, (True, False)))
    assert sum(results) == 1
    final = service.get_order(owner, order.id)
    product = service.list_products(owner)[0]
    assert product.reserved == (1 if final.status == OrderStatus.HELD else 0)
    assert final.status in {OrderStatus.HELD, OrderStatus.EXPIRED}


def test_cancel_and_expiry_race_releases_stock_once() -> None:
    from threading import Barrier

    service, repo, owner, clock, pid = setup()
    service.set_reservation_ttl(owner, "settings", 1, 60)
    order = service.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    clock.value += timedelta(seconds=60)
    barrier = Barrier(2)

    def race(cancel: bool) -> bool:
        barrier.wait()
        try:
            if cancel:
                service.cancel_order(owner, "cancel", order.id, order.version)
            else:
                service.expire_order(owner, "expiry", order.id, order.version)
            return True
        except DomainError as error:
            assert error.code == "stale_version"
            return False

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sum(pool.map(race, (True, False))) == 1
    with repo.transaction("seller") as data:
        assert data.products[pid].stock == 3 and data.products[pid].reserved == 0
        assert (
            sum(
                event.action in {"order.cancelled", "order.expired"}
                for event in data.audit
            )
            == 1
        )


def test_legacy_order_and_settings_codec_remain_safe() -> None:
    from api.domain.models import Order
    from api.domain.reservations import ReservationSettings
    from api.repo.codec import decode, decode_result, encode, encode_result

    service, _, owner, clock, pid = setup()
    order = service.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    raw = encode(order)
    raw.pop("confirmed_at")
    raw.pop("reservation_expires_at")
    legacy = decode(Order, raw)
    assert legacy.confirmed_at is legacy.reservation_expires_at is None
    for fields in (
        {"confirmed_at": "not-a-time"},
        {"reservation_expires_at": clock.now() - timedelta(seconds=1)},
    ):
        with pytest.raises(DomainError) as bad:
            decode(Order, encode(order) | fields)
        assert bad.value.status == 503
    policy = ReservationSettings(60, 2)
    assert decode_result(encode_result(policy)) == policy


def test_local_worker_sweeps_once_and_always_closes_resources(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    from types import SimpleNamespace

    from api import reservation_worker

    service, _, owner, clock, pid = setup()
    service.set_reservation_ttl(owner, "settings", 1, 60)
    order = service.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    clock.value += timedelta(seconds=60)
    closed: list[bool] = []
    app = SimpleNamespace(
        state=SimpleNamespace(
            commerce=service, close_resources=lambda: closed.append(True)
        )
    )
    monkeypatch.setattr(reservation_worker, "create_emulator_app", lambda: app)
    assert (
        reservation_worker.main(["--seller-id", "seller", "--actor-uid", "owner"]) == 0
    )
    assert order.id in capsys.readouterr().out
    assert closed == [True]
    assert (
        reservation_worker.main(["--seller-id", "other", "--actor-uid", "owner"]) == 1
    )
    assert closed == [True, True]
