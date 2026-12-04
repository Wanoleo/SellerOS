from datetime import UTC, datetime
from io import BytesIO

import pytest
from PIL import Image

from api.ai_contracts import ReceiptExtraction, ingest_extraction
from api.domain.models import PaymentMode, PaymentStatus
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.evidence import EvidenceService
from api.services.image_validation import prepare_image
from api.services.reconciliation import RuleReconciler
from api.tests.test_payments import CSV, setup


def tagged_image(software: str) -> bytes:
    exif = Image.Exif()
    exif[305] = software
    output = BytesIO()
    Image.new("RGB", (32, 32), "white").save(output, format="PNG", exif=exif)
    return output.getvalue()


@pytest.mark.parametrize(
    "software,flag", [("Synthetic GIMP editor", True), ("Synthetic camera", False)]
)
def test_explicit_editing_metadata_is_an_advisory_signal_and_is_stripped(
    software: str, flag: bool
) -> None:
    prepared = prepare_image(tagged_image(software), "image/png")
    assert prepared.metadata_anomaly is flag
    with Image.open(BytesIO(prepared.display)) as cleaned:
        assert not cleaned.getexif()


def test_metadata_signal_cannot_verify_even_when_extracted_fields_match_merchant() -> (
    None
):
    payments, repo, actor, pid = setup()
    payments.reconciler = RuleReconciler()
    images = EvidenceService(repo, MemoryEvidenceStorage())
    uploaded = images.upload(
        actor, "receipt", tagged_image("Synthetic GIMP editor"), "image/png"
    )
    payments.import_statement_csv(actor, "csv", CSV)
    order = payments.confirm_order(
        actor, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = ingest_extraction(
        payments,
        images,
        actor,
        "claim",
        order.id,
        order.version,
        uploaded.id,
        ReceiptExtraction(
            reference="TXN-A1",
            amount_paisa=500000,
            timestamp=datetime(2026, 12, 1, 7, tzinfo=UTC),
            sender_last4="1234",
            confidence_bps={
                "reference": 9900,
                "amount": 9900,
                "timestamp": 9900,
                "sender": 9900,
            },
        ),
    )
    assert claim.advisory_hold
    held = payments.reconcile_claim(actor, "review", claim.id, claim.version)
    assert held.payment_status != PaymentStatus.VERIFIED
    with repo.transaction(actor.seller_id) as data:
        assert not data.allocations
    # A manual field entry cannot silently suppress the stored metadata signal.
    from api.tests.test_payments import evidence

    other = payments.confirm_order(
        actor, "manual-order", "other", [(pid, 1)], PaymentMode.PREPAID
    )
    manual = payments.record_claim(
        actor,
        "manual",
        other.id,
        other.version,
        evidence(
            evidence_id=uploaded.id,
            evidence_sha256=uploaded.sha256,
        ),
        require_stored_evidence=True,
    )
    assert manual.advisory_hold
