from dataclasses import asdict
from datetime import UTC, datetime
from unittest.mock import patch

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from pydantic import ValidationError

from api.app import create_app
from api.demo import synthetic_receipt
from api.domain.models import Actor, DomainError, PaymentMode, Role
from api.privacy_http import ErasureBody
from api.repo.memory import MemoryRepository
from api.repo.privacy_store import MemoryErasureStore
from api.schemas import EvidenceView
from api.security.auth import FirebaseTokenVerifier
from api.security.customer_vault import CustomerVault
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.customers import CustomerService
from api.services.evidence import EvidenceService
from api.services.jobs import JobService
from api.services.messages import MessageService
from api.services.payments import PaymentService
from api.services.privacy import PrivacyService
from api.settings import Settings
from api.tests.test_jobs import Clock
from api.tests.test_payments import KEY


def environment() -> tuple[
    PaymentService, EvidenceService, CustomerService, PrivacyService, Actor, Clock
]:
    repo, storage, clock = MemoryRepository(), MemoryEvidenceStorage(), Clock()
    repo.seed_member("seller", "owner", Role.OWNER)
    repo.seed_member("seller", "staff", Role.STAFF)
    repo.seed_member("other", "owner", Role.OWNER)
    vault = CustomerVault(Fernet.generate_key())
    payments = PaymentService(repo, clock=clock, demo_enabled=True, reference_key=KEY)
    images = EvidenceService(repo, storage, clock=clock)
    customers = CustomerService(repo, vault, KEY, clock)
    privacy = PrivacyService(
        repo, storage, MemoryErasureStore(repo), KEY, vault, enabled=True
    )
    privacy.clock = clock
    return (
        payments,
        images,
        customers,
        privacy,
        Actor("owner", "seller", Role.OWNER),
        clock,
    )


def test_customer_ciphertext_is_scoped_and_replays_never_store_plain_contacts() -> None:
    _, _, customers, privacy, owner, _ = environment()
    record = customers.upsert(
        owner,
        "profile",
        "customer",
        0,
        "Synthetic Buyer",
        "03001234567",
        "Synthetic Street",
        "Chocolate",
        "ur",
    )
    assert "Synthetic Buyer" not in repr(record) and "03001234567" not in repr(record)
    assert customers.get(owner, "customer").phone == "+923001234567"
    assert (
        customers.upsert(
            owner,
            "profile",
            "customer",
            0,
            "Synthetic Buyer",
            "03001234567",
            "Synthetic Street",
            "Chocolate",
            "ur",
        )
        == record
    )
    with pytest.raises(DomainError):
        customers.vault.open("other", "customer", record.sealed)
    with pytest.raises(DomainError):
        customers.get(Actor("owner", "other", Role.OWNER), "customer")
    exported = privacy.export(owner, "customers")
    assert exported["items"][0]["name"] == "Synthetic Buyer"  # type: ignore[index]
    with pytest.raises(DomainError) as forbidden:
        privacy.export(Actor("staff", "seller", Role.STAFF), "customers")
    assert forbidden.value.status == 403


def test_product_photos_and_variant_stock_use_validated_seller_references() -> None:
    payments, images, _, _, owner, _ = environment()
    photo = images.upload(owner, "photo", synthetic_receipt("photo"), "image/png")
    parent = payments.create_product(owner, "parent", "Box", 500000, 470000, 0)
    variant = payments.create_product(
        owner,
        "variant",
        "Chocolate Box",
        500000,
        470000,
        2,
        photo_evidence_ids=[photo.id],
        variant_of=parent.id,
        variant_attributes={"flavor": "chocolate"},
    )
    assert variant.photo_evidence_ids == (photo.id,)
    assert dict(variant.variant_attributes) == {"flavor": "chocolate"}
    with pytest.raises(DomainError):
        payments.create_product(
            owner,
            "chain",
            "Invalid nested variant",
            500000,
            470000,
            2,
            variant_of=variant.id,
        )
    with pytest.raises(DomainError):
        payments.create_product(
            owner,
            "photo-missing",
            "Box",
            500000,
            470000,
            2,
            photo_evidence_ids=["other-photo"],
        )
    order = payments.confirm_order(
        owner, "order", "customer", [(variant.id, 1)], PaymentMode.COD
    )
    assert (
        order.total_paisa == 500000
        and payments.get_product(owner, variant.id).reserved == 1
    )
    payments.archive_product(owner, "archive-parent", parent.id, parent.version)
    with pytest.raises(DomainError):
        payments.confirm_order(
            owner, "new-order", "customer", [(variant.id, 1)], PaymentMode.COD
        )


def test_retention_is_recoverable_and_removes_old_unused_media_and_chat() -> None:
    payments, images, _, privacy, owner, clock = environment()
    image = images.upload(owner, "old", synthetic_receipt("old"), "image/png")
    messages = MessageService(
        payments.repo,
        JobService(payments.repo, clock=clock),
        clock=clock,
        demo_enabled=True,
    )
    messages.open_simulated_conversation(owner, "open", "conversation", "customer")
    messages.ingest_text(
        owner, "message", "conversation", "client", "Synthetic old text"
    )
    clock.advance(91 * 86400)
    with (
        patch.object(
            images.storage,
            "retire",
            side_effect=DomainError("storage_unavailable", "Synthetic outage", 503),
        ),
        pytest.raises(DomainError),
    ):
        privacy.purge_expired(owner, "retention", 1)
    assert images.get_evidence(owner, image.id).status == "purging"
    EvidenceView.model_validate(asdict(images.get_evidence(owner, image.id)))
    with pytest.raises(DomainError):
        images.upload(owner, "old", synthetic_receipt("old"), "image/png")
    result = privacy.purge_expired(owner, "retention", 1)
    assert (
        result.status == "complete"
        and result.evidence_ids == (image.id,)
        and len(result.messages) == 1
    )
    assert privacy.purge_expired(owner, "retention", 1) == result
    assert messages.list_messages(owner, "conversation") == []
    with pytest.raises(DomainError):
        images.get_evidence(owner, image.id)


def test_retention_does_not_delete_catalog_photos() -> None:
    payments, images, _, privacy, owner, clock = environment()
    photo = images.upload(owner, "photo", synthetic_receipt("photo"), "image/png")
    payments.create_product(
        owner, "product", "Synthetic Box", 100, 100, 2, photo_evidence_ids=[photo.id]
    )
    clock.advance(31 * 86400)
    result = privacy.purge_expired(owner, "retention", 1)
    assert result.skipped_active == 1 and result.evidence_ids == ()
    assert images.get_content(owner, photo.id)


def test_tenant_erasure_denies_new_work_resumes_and_preserves_other_tenants() -> None:
    payments, images, customers, privacy, owner, clock = environment()
    customers.upsert(
        owner,
        "profile",
        "customer",
        0,
        "Synthetic Buyer",
        "03001234567",
        "Synthetic Street",
        "",
        "en",
    )
    product = payments.create_product(owner, "p", "Box", 100, 100, 10)
    image = images.upload(owner, "image", synthetic_receipt("A1"), "image/png")
    other = Actor("owner", "other", Role.OWNER)
    other_product = payments.create_product(other, "p", "Other Box", 100, 100, 3)
    other_image = images.upload(other, "image", synthetic_receipt("other"), "image/png")
    request = privacy.request_erasure(owner, "erase", "Synthetic tenant offboarding")
    assert (
        privacy.request_erasure(owner, "erase", "Synthetic tenant offboarding")
        == request
    )
    with pytest.raises(DomainError):
        payments.confirm_order(
            owner, "blocked", "customer", [(product.id, 1)], PaymentMode.COD
        )
    with pytest.raises(DomainError):
        privacy.status("seller", "staff", request.id)
    clock.advance(16)
    for step in range(20):
        previous = request
        request = privacy.advance(
            "seller", "owner", request.id, f"step-{step}", request.version
        )
        assert (
            privacy.advance(
                "seller", "owner", request.id, f"step-{step}", previous.version
            )
            == request
        )
        if request.phase == "complete":
            break
    assert request.phase == "complete"
    with pytest.raises(DomainError):
        customers.get(owner, "customer")
    assert ("seller", image.id) not in images.storage.objects  # type: ignore[attr-defined]
    assert payments.get_product(other, other_product.id) == other_product
    assert images.get_content(other, other_image.id)


class RecentVerifier:
    def verify(self, token: str) -> str:
        return token

    def verify_recent(self, token: str) -> str:
        if token == "stale":
            raise DomainError("reauthentication_required", "Sign in again", 401)
        return token


def test_privacy_http_requires_recent_owner_and_strict_confirmation() -> None:
    payments, images, customers, _, _, _ = environment()
    client = TestClient(
        create_app(
            Settings(app_env="test", demo_enabled=True),
            commerce=payments,
            evidence=images,
            customer_vault=customers.vault,
            token_verifier=RecentVerifier(),
        )
    )
    path = "/sellers/seller/privacy/policy"
    assert client.get(path).status_code == 401
    assert (
        client.get(path, headers={"Authorization": "Bearer stale"}).status_code == 401
    )
    assert (
        client.get(path, headers={"Authorization": "Bearer staff"}).status_code == 403
    )
    assert (
        client.get(path, headers={"Authorization": "Bearer owner"}).status_code == 200
    )


@pytest.mark.parametrize("confirmation", [1, "true", "yes", False, None])
def test_erasure_confirmation_requires_a_literal_boolean(confirmation: object) -> None:
    with pytest.raises(ValidationError):
        ErasureBody.model_validate({"confirm": confirmation, "reason": "Synthetic"})


@pytest.mark.parametrize("age", [0, 299, 301, 3600])
def test_firebase_privacy_reauthentication_uses_auth_time(age: int) -> None:
    verifier = FirebaseTokenVerifier(object())
    with patch(
        "firebase_admin.auth.verify_id_token",
        return_value={
            "uid": "owner",
            "auth_time": int(datetime.now(UTC).timestamp()) - age,
        },
    ):
        if age <= 300:
            assert verifier.verify_recent("synthetic-token") == "owner"
        else:
            with pytest.raises(DomainError) as caught:
                verifier.verify_recent("synthetic-token")
            assert caught.value.status == 401
