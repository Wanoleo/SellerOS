"""Run only against explicitly configured local emulators; never use cloud credentials."""

import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import httpx
import pytest

from api.domain.models import Actor, DomainError, OrderStatus, PaymentMode, Role
from api.repo.base import Repository
from api.repo.local import emulator_repository
from api.repo.memory import MemoryRepository
from api.services.commerce import CommerceService


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_repository_commerce_parity(storage: str) -> None:
    sid = "test-" + uuid4().hex
    repo: Repository
    if storage == "firestore":
        firestore_repo = emulator_repository("demo-selleros-local")
        firestore_repo.client.collection("sellers").document(sid).collection(
            "members"
        ).document("owner").set({"role": "owner"})
        repo = firestore_repo
    else:
        memory_repo = MemoryRepository()
        memory_repo.seed_member(sid, "owner", Role.OWNER)
        repo = memory_repo
    actor = Actor("owner", sid, Role.OWNER)
    service = CommerceService(repo, demo_enabled=True)
    p = service.create_product(actor, "p", "Synthetic box", 500000, 470000, 2)
    assert service.create_product(actor, "p", "Synthetic box", 500000, 470000, 2) == p
    order = service.confirm_order(actor, "o", "customer", [(p.id, 1)], PaymentMode.COD)
    approved = service.approve_dispatch(actor, "a", order.id, order.version)
    shipped = service.dispatch_simulated(actor, "d", order.id, approved.version)
    assert shipped.status == OrderStatus.DISPATCHED
    assert CommerceService(repo).get_order(actor, order.id) == shipped
    assert service.list_products(actor)[0].stock == 1
    assert service.list_products(actor)[0].reserved == 0
    with pytest.raises(DomainError):
        service.get_order(Actor("owner", "other-" + sid, Role.OWNER), order.id)


def test_firestore_survives_repository_recreation_and_rolls_back() -> None:
    repo = emulator_repository("demo-selleros-local")
    sid = "test-" + uuid4().hex
    repo.client.collection("sellers").document(sid).collection("members").document(
        "owner"
    ).set({"role": "owner"})
    actor = Actor("owner", sid, Role.OWNER)
    service = CommerceService(repo)
    p = service.create_product(actor, "p", "Synthetic box", 500000, 470000, 1)
    with pytest.raises(DomainError):
        service.confirm_order(
            actor, "o", "customer", [(p.id, 1), ("missing", 1)], PaymentMode.PREPAID
        )
    restarted = CommerceService(emulator_repository("demo-selleros-local"))
    assert restarted.list_products(actor)[0].reserved == 0
    assert restarted.create_product(actor, "p", "Synthetic box", 500000, 470000, 1) == p


def test_firestore_last_stock_and_replay_under_contention() -> None:
    repo = emulator_repository("demo-selleros-local")
    sid = "test-" + uuid4().hex
    repo.client.collection("sellers").document(sid).collection("members").document(
        "owner"
    ).set({"role": "owner"})
    actor = Actor("owner", sid, Role.OWNER)
    service = CommerceService(repo)
    p = service.create_product(actor, "p", "Synthetic box", 500000, 470000, 1)

    def attempt(index: int) -> str:
        try:
            return service.confirm_order(
                actor, f"o-{index}", "customer", [(p.id, 1)], PaymentMode.PREPAID
            ).id
        except DomainError as exc:
            assert exc.code in {"insufficient_stock", "transaction_conflict"}
            return ""

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(attempt, range(4)))
    assert sum(bool(result) for result in results) == 1
    assert service.list_products(actor)[0].reserved == 1


def test_firestore_client_rules_deny_access() -> None:
    # The factory rejects non-loopback endpoints before the REST requests below.
    emulator_repository("demo-selleros-local")
    endpoint = os.environ["FIRESTORE_EMULATOR_HOST"]
    base = f"http://{endpoint}/v1/projects/demo-selleros-local/databases/(default)/documents"
    for sid in ("synthetic-seller-a", "synthetic-seller-b"):
        url = f"{base}/sellers/{sid}/products/synthetic-box"
        assert httpx.get(url, timeout=10, trust_env=False).status_code == 403
        assert (
            httpx.patch(
                url, json={"fields": {}}, timeout=10, trust_env=False
            ).status_code
            == 403
        )
        assert httpx.delete(url, timeout=10, trust_env=False).status_code == 403


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_csv_import_repository_parity(storage: str) -> None:
    from api.services.statement_csv import reference_digest

    key = b"synthetic-reference-key-for-tests-only"
    sid = "test-" + uuid4().hex
    repo: Repository
    if storage == "firestore":
        firestore_repo = emulator_repository("demo-selleros-local")
        firestore_repo.client.collection("sellers").document(sid).collection(
            "members"
        ).document("owner").set({"role": "owner"})
        repo = firestore_repo
    else:
        memory_repo = MemoryRepository()
        memory_repo.seed_member(sid, "owner", Role.OWNER)
        repo = memory_repo
    actor = Actor("owner", sid, Role.OWNER)
    backend = CommerceService(repo, reference_key=key)
    csv = "txn_id,amount,timestamp,sender_last4\nTXN-A1,5000,2026-12-01T12:00:00+05:00,1234\n"
    original = backend.import_statement_csv(actor, "first", csv)
    assert original.imported_rows == 1
    restarted = CommerceService(repo, reference_key=key)
    assert restarted.import_statement_csv(actor, "first", csv) == original
    duplicate = restarted.import_statement_csv(actor, "second", csv)
    assert duplicate.duplicate_rows == 1 and duplicate.imported_rows == 0
    digest = reference_digest(sid, "TXN-A1", key)
    stored = repo.run(sid, lambda uow: uow.get_statement_row(digest))
    assert stored is not None and stored.amount_paisa == 500000
    with pytest.raises(DomainError):
        restarted.import_statement_csv(
            actor, "conflict", csv.replace(",5000,", ",6000,")
        )
