from collections.abc import Mapping
from dataclasses import replace
from datetime import UTC, datetime
from unittest.mock import MagicMock, patch

import pytest

from api.domain.models import (
    DomainError,
    Order,
    OrderItem,
    PaymentMode,
    PaymentStatus,
    Product,
)
from api.repo.base import UnitOfWork
from api.repo.codec import decode, decode_result, encode, encode_result
from api.repo.firestore import MAX_READS, FirestoreRepository, FirestoreUnitOfWork
from api.repo.local import emulator_repository


def product() -> Product:
    return Product("box", "Synthetic box", 500000, 470000, 10)


def snapshot(raw: Mapping[str, object] | None, key: str = "box") -> MagicMock:
    result = MagicMock()
    result.id = key
    result.exists = raw is not None
    result.to_dict.return_value = raw
    return result


def test_codec_round_trip_and_replay_types() -> None:
    p = product()
    order = Order(
        "order",
        "customer",
        (OrderItem("box", 1, 500000),),
        PaymentMode.PREPAID,
        PaymentStatus.AWAITING,
    )
    assert decode(Product, encode(p)) == p
    assert decode(Order, encode(order)) == order
    assert decode_result(encode_result(p)) == p
    assert decode_result(encode_result(order)) == order


@pytest.mark.parametrize(
    "fields",
    [
        {"stock": True},
        {"price_paisa": 1.5},
        {"schema_version": 2},
        {"schema_version": True},
        {"unexpected": "value"},
    ],
)
def test_corrupt_storage_fails_closed(fields: dict[str, object]) -> None:
    with pytest.raises(DomainError) as caught:
        decode(Product, encode(product()) | fields)
    assert caught.value.code == "invalid_storage"
    assert caught.value.status == 503


def test_codec_does_not_accept_unknown_order_state() -> None:
    order = Order(
        "order",
        "customer",
        (OrderItem("box", 1, 500000),),
        PaymentMode.PREPAID,
        PaymentStatus.AWAITING,
    )
    with pytest.raises(DomainError):
        decode(Order, encode(order) | {"status": "PAID_BY_AI"})


def test_stages_all_writes_and_preserves_created_at() -> None:
    root, transaction = MagicMock(), MagicMock()
    ref = root.collection.return_value.document.return_value
    original = datetime(2026, 1, 1, tzinfo=UTC)
    ref.get.return_value = snapshot(encode(product()) | {"created_at": original})
    uow = FirestoreUnitOfWork(root, transaction)
    p = uow.get_product("box")
    assert p is not None
    uow.put_product(replace(p, reserved=1, version=2))
    staged = uow.get_product("box")
    assert staged is not None and staged.reserved == 1
    transaction.set.assert_not_called()
    transaction.create.assert_not_called()
    uow.flush()
    assert transaction.set.call_args.args[1]["created_at"] == original
    assert transaction.set.call_args.args[1]["schema_version"] == 1
    ref.get.assert_called_once_with(transaction=transaction, timeout=10)


def test_new_record_uses_create_precondition() -> None:
    root, transaction = MagicMock(), MagicMock()
    root.collection.return_value.document.return_value.get.return_value = snapshot(None)
    uow = FirestoreUnitOfWork(root, transaction)
    uow.put_product(product())
    transaction.create.assert_not_called()
    uow.flush()
    transaction.create.assert_called_once()
    transaction.set.assert_not_called()


def test_no_unbounded_queries_or_silent_overflow() -> None:
    root, transaction = MagicMock(), MagicMock()
    query = root.collection.return_value
    query.order_by.return_value = query
    query.limit.return_value = query
    query.stream.return_value = [snapshot(encode(product()))]
    uow = FirestoreUnitOfWork(root, transaction)
    assert uow.list_products(1, None) == [product()]
    query.limit.assert_called_with(1)
    with pytest.raises(DomainError):
        uow.list_products(101, None)
    uow.reads = MAX_READS
    with pytest.raises(DomainError):
        uow.get_order("new-order")


def test_audit_append_rejects_existing_id() -> None:
    from api.domain.models import AuditEvent

    root, transaction = MagicMock(), MagicMock()
    event = AuditEvent("audit", "owner", "product.created", "box", datetime.now(UTC))
    root.collection.return_value.document.return_value.get.return_value = snapshot(
        encode(event), "audit"
    )
    uow = FirestoreUnitOfWork(root, transaction)
    with pytest.raises(DomainError):
        uow.append_audit(event)
    transaction.create.assert_not_called()


def test_repository_does_not_flush_failed_callback() -> None:
    client = MagicMock()
    client.collection.return_value.document.return_value.collection.return_value.document.return_value.get.return_value = snapshot(
        None
    )
    # Execute the callback directly. Real retry/commit semantics require emulator tests.
    with patch("api.repo.firestore.firestore.transactional", side_effect=lambda fn: fn):
        repo = FirestoreRepository(client)

        def fail(uow: UnitOfWork) -> None:
            uow.put_product(product())
            raise DomainError("synthetic_failure", "Synthetic failure")

        with pytest.raises(DomainError):
            repo.run("seller", fail)
    client.transaction.return_value.create.assert_not_called()
    client.transaction.return_value.set.assert_not_called()


def test_tenant_path_and_membership_are_not_client_roles() -> None:
    client = MagicMock()
    raw = {"role": "owner"}
    client.collection.return_value.document.return_value.collection.return_value.document.return_value.get.return_value = snapshot(
        raw
    )
    with patch("api.repo.firestore.firestore.transactional", side_effect=lambda fn: fn):
        repo = FirestoreRepository(client)
        assert repo.member_role("seller-a", "owner") == "owner"
        client.collection.assert_called_with("sellers")
        client.collection.return_value.document.assert_called_with("seller-a")
        with pytest.raises(DomainError):
            repo.member_role("../seller-b", "owner")


@pytest.mark.parametrize(
    "endpoint",
    [
        "",
        "firestore.googleapis.com:443",
        "127.0.0.1:8180/path",
        "user@localhost:8180",
        "[::1",
        "localhost",
    ],
)
def test_local_factory_refuses_cloud_or_malformed_endpoints(
    endpoint: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", endpoint)
    with pytest.raises(DomainError) as caught:
        emulator_repository("demo-selleros-local")
    assert caught.value.code == "emulator_required"


def test_local_factory_refuses_real_project(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8180")
    with pytest.raises(DomainError):
        emulator_repository("selleros-production")


def test_local_factory_uses_anonymous_credentials(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8180")
    with patch("api.repo.local.firestore.Client") as client:
        emulator_repository("demo-selleros-local")
        assert client.call_args.kwargs["project"] == "demo-selleros-local"
        assert (
            type(client.call_args.kwargs["credentials"]).__name__
            == "AnonymousCredentials"
        )
