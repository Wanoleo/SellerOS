import base64
from datetime import UTC, datetime
from typing import Any, cast

import pytest
from cryptography.fernet import Fernet

from api.domain.models import Actor, DomainError, Role
from api.repo.memory import MemoryRepository
from api.security.customer_vault import CustomerVault
from api.services.connected_demo import prepare
from api.services.customers import CustomerService
from api.services.jobs import JobService
from api.services.messages import MessageService
from api.services.payments import PaymentService
from api.services.reconciliation import RuleReconciler


def fixture() -> tuple[PaymentService, MessageService, CustomerService, Actor]:
    repo = MemoryRepository()
    repo.seed_member("demo", "owner", Role.OWNER)
    actor = Actor("owner", "demo", Role.OWNER)
    backend = PaymentService(
        repo,
        reference_key=b"synthetic-demo-reference-key-only",
        reconciler=RuleReconciler(),
    )
    messages = MessageService(repo, JobService(repo), demo_enabled=True)
    customers = CustomerService(
        repo, CustomerVault(Fernet.generate_key()), backend.reference_key
    )
    return backend, messages, customers, actor


def test_connected_setup_is_additive_idempotent_and_cannot_verify_or_approve() -> None:
    backend, messages, customers, actor = fixture()
    stamp = datetime.now(UTC)
    first: Any = prepare(backend, messages, customers, actor, "a" * 32, "golden", stamp)
    second = prepare(backend, messages, customers, actor, "a" * 32, "golden", stamp)
    assert first == second
    from api.services.image_validation import prepare_image

    image_a = prepare_image(
        base64.b64decode(first["receipts"][0]["png_base64"]), "image/png"
    )
    image_b = prepare_image(
        base64.b64decode(first["receipts"][1]["png_base64"]), "image/png"
    )
    assert (int(image_a.dhash, 16) ^ int(image_b.dhash, 16)).bit_count() > 8
    assert len(first["conversations"]) == 3
    assert backend.list_orders(actor) == []
    assert base64.b64decode(first["receipts"][0]["png_base64"]).startswith(b"\x89PNG")
    assert (
        len(cast(MemoryRepository, backend.repo)._tenants[actor.seller_id].allocations)
        == 0
    )
    assert (
        len(cast(MemoryRepository, backend.repo)._tenants[actor.seller_id].approvals)
        == 0
    )


def test_setup_denies_staff_disabled_simulation_and_other_tenant() -> None:
    backend, messages, customers, actor = fixture()
    cast(MemoryRepository, backend.repo).seed_member(
        actor.seller_id, "staff", Role.STAFF
    )
    for who in [
        Actor("staff", actor.seller_id, Role.STAFF),
        Actor(actor.uid, "other", Role.OWNER),
    ]:
        with pytest.raises(DomainError):
            prepare(
                backend, messages, customers, who, "a" * 32, "golden", datetime.now(UTC)
            )
    messages.demo_enabled = False
    with pytest.raises(DomainError):
        prepare(
            backend, messages, customers, actor, "a" * 32, "golden", datetime.now(UTC)
        )


def test_connected_setup_rejects_reused_request_key_with_different_payload() -> None:
    backend, messages, customers, actor = fixture()
    stamp = datetime.now(UTC)
    prepare(
        backend,
        messages,
        customers,
        actor,
        "a" * 32,
        "golden",
        stamp,
        request_key="same-request",
    )
    before = len(backend.list_products(actor))
    with pytest.raises(DomainError) as conflict:
        prepare(
            backend,
            messages,
            customers,
            actor,
            "b" * 32,
            "v2",
            stamp,
            request_key="same-request",
        )
    assert conflict.value.code == "idempotency_conflict"
    assert len(backend.list_products(actor)) == before
