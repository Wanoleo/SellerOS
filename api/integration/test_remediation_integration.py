import pytest
from cryptography.fernet import Fernet

from api.demo import synthetic_receipt
from api.domain.audit import state_hashes
from api.domain.jobs import JobKind
from api.domain.models import DomainError, Product
from api.integration.test_payment_ledger_integration import KEY, environment
from api.repo.base import UnitOfWork
from api.repo.firestore import FirestoreRepository
from api.repo.memory import MemoryRepository
from api.repo.privacy_store import FirestoreErasureStore, MemoryErasureStore
from api.security.customer_vault import CustomerVault
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.customers import CustomerService
from api.services.evidence import EvidenceService
from api.services.jobs import JobService
from api.services.privacy import PrivacyService
from api.tests.test_jobs import Clock


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_transaction_audit_hashes_cover_same_canonical_business_record(
    storage: str,
) -> None:
    _, repo, actor, _ = environment(storage)
    product = Product("canonical-product", "Synthetic Box", 100, 100, 2)

    def create(uow: UnitOfWork) -> tuple[str, str]:
        uow.put_product(product)
        return uow.audit_hashes()

    assert repo.run(actor.seller_id, create) == state_hashes(
        {}, {("products", product.id): product}
    )
    jobs = JobService(repo, clock=Clock())

    def queue(uow: UnitOfWork) -> tuple[tuple[str, str], tuple[str, str]]:
        job = jobs.stage_job(
            uow, actor, "canonical-job", JobKind.SALES_MESSAGE, "message", 1
        )
        return uow.audit_hashes(), state_hashes({}, {("outbox", job.id): job})

    actual, expected = repo.run(actor.seller_id, queue)
    assert actual == expected


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_encrypted_profiles_photos_retention_and_erasure_parity(storage: str) -> None:
    payments, repo, actor, _ = environment(storage)
    clock = Clock()
    payments.clock = clock
    blobs = MemoryEvidenceStorage()
    images = EvidenceService(repo, blobs, clock=clock)
    vault = CustomerVault(Fernet.generate_key())
    customers = CustomerService(repo, vault, KEY, clock)
    if isinstance(repo, MemoryRepository):
        eraser = MemoryErasureStore(repo)
    else:
        assert isinstance(repo, FirestoreRepository)
        eraser = FirestoreErasureStore(repo)  # type: ignore[assignment]
    privacy = PrivacyService(repo, blobs, eraser, KEY, vault, enabled=True)
    privacy.clock = clock
    record = customers.upsert(
        actor,
        "customer",
        "customer",
        0,
        "Synthetic Buyer",
        "03001234567",
        "Synthetic Street",
        "",
        "en",
    )
    assert customers.get(actor, record.id).phone == "+923001234567"
    stored = repo.run(actor.seller_id, lambda uow: uow.get_customer(record.id))
    assert stored is not None and "Synthetic Buyer" not in stored.sealed
    assert privacy.export(actor, "customers")["items"]
    photo = images.upload(actor, "photo", synthetic_receipt("photo"), "image/png")
    unused = images.upload(actor, "unused", synthetic_receipt("unused"), "image/png")
    parent = payments.create_product(actor, "parent", "Base", 100, 100, 0)
    payments.create_product(
        actor,
        "child",
        "Variant",
        100,
        100,
        2,
        photo_evidence_ids=[photo.id],
        variant_of=parent.id,
        variant_attributes={"flavor": "chocolate"},
    )
    clock.advance(31 * 86400)
    result = privacy.purge_expired(actor, "purge", 1)
    assert result.evidence_ids == (unused.id,) and result.skipped_active == 1
    assert images.get_content(actor, photo.id)
    with pytest.raises(DomainError):
        images.get_evidence(actor, unused.id)
    request = privacy.request_erasure(actor, "erase", "Synthetic scoped erasure")
    with pytest.raises(DomainError):
        payments.list_products(actor)
    clock.advance(16)
    for step in range(25):
        request = privacy.advance(
            actor.seller_id, actor.uid, request.id, f"step-{step}", request.version
        )
        if request.phase == "complete":
            break
    assert request.phase == "complete"
    assert privacy.status(actor.seller_id, actor.uid, request.id).phase == "complete"
    with pytest.raises(DomainError):
        privacy.status(actor.seller_id, "outsider", request.id)
