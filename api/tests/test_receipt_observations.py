import pytest
from cryptography.fernet import Fernet
from pydantic import ValidationError

from api.ai_contracts import ReceiptExtraction
from api.receipt_observations import ReceiptObservations
from api.security.sealed_text import SealedTextVault


def test_receipt_identity_requires_per_field_confidence_and_minimizes_numbers() -> None:
    observed = ReceiptObservations(
        sender_name="Synthetic buyer",
        sender_phone="03001234567",
        receiver_name="Synthetic shop",
        receiver_last4="1234",
        channel="JazzCash",
        confidence_bps={
            "sender_name": 9900,
            "sender_phone": 9800,
            "receiver_name": 9800,
            "receiver_last4": 9800,
            "channel": 9900,
        },
    )
    assert observed.sender_phone == "+923001234567" and not observed.needs_review()
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    sealed = vault.seal(
        "seller", "receipt", "receipt-observations", observed.model_dump_json()
    )
    assert "Synthetic" not in sealed and "03001234567" not in sealed
    assert (
        ReceiptObservations.model_validate_json(
            vault.open("seller", "receipt", "receipt-observations", sealed)
        )
        == observed
    )
    for values in [
        {"sender_name": "Missing confidence"},
        {
            "sender_name": "Account 1234567890123",
            "confidence_bps": {"sender_name": 9900},
        },
        {"sender_phone": "12345678901234567", "confidence_bps": {"sender_phone": 9900}},
        {"channel": "wallet", "confidence_bps": {"channel": 10001}},
    ]:
        with pytest.raises((ValidationError, ValueError)):
            ReceiptObservations.model_validate(values)


def test_receipt_observations_are_encrypted_with_the_claim_and_do_not_verify_it() -> (
    None
):
    from api.ai_contracts import ExtractReceiptHandler
    from api.demo import synthetic_receipt
    from api.domain.jobs import JobKind, JobStatus
    from api.domain.models import PaymentMode, PaymentStatus
    from api.security.evidence_storage import MemoryEvidenceStorage
    from api.services.evidence import EvidenceService
    from api.services.intake import IntakeService
    from api.services.jobs import JobService
    from api.tests.test_payments import setup
    from api.tests.test_receipt_intake import FixtureExtractor

    payments, repo, actor, pid = setup()
    images = EvidenceService(repo, MemoryEvidenceStorage())
    jobs = JobService(repo)
    vault = SealedTextVault(Fernet(Fernet.generate_key()))

    class Extractor(FixtureExtractor):
        def extract(self, sanitized_png: bytes) -> ReceiptExtraction:
            result = super().extract(sanitized_png)
            result.observations = ReceiptObservations(
                sender_name="Synthetic payer",
                channel="JazzCash",
                confidence_bps={"sender_name": 9800, "channel": 9900},
            )
            return result

    jobs.handlers[JobKind.EXTRACT_RECEIPT] = ExtractReceiptHandler(
        payments, images, Extractor(), observation_vault=vault
    )
    order = payments.confirm_order(
        actor, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    image = images.upload(actor, "image", synthetic_receipt("A1"), "image/png")
    job = IntakeService(jobs).submit(
        actor, "receipt", order.id, image.id, order.version
    )
    result = jobs.run_once(actor, job.id, "worker")
    assert result is not None and result.status == JobStatus.SUCCEEDED
    with repo.transaction(actor.seller_id) as data:
        submission = data.receipt_submissions[job.target_id]
        assert submission.observations_sealed and "Synthetic payer" not in repr(
            submission
        )
        observed = vault.open(
            actor.seller_id,
            submission.id,
            "receipt-observations",
            submission.observations_sealed,
        )
        assert (
            ReceiptObservations.model_validate_json(observed).sender_name
            == "Synthetic payer"
        )
        assert (
            not data.allocations
            and data.orders[order.id].payment_status != PaymentStatus.VERIFIED
        )
