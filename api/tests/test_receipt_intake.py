from datetime import timedelta

import pytest
from pydantic import ValidationError

from api.ai_contracts import ExtractReceiptHandler, ReceiptExtraction
from api.demo import synthetic_receipt
from api.domain.jobs import JobKind, JobStatus
from api.domain.models import DomainError, PaymentMode, PaymentStatus
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.evidence import EvidenceService
from api.services.intake import IntakeService
from api.services.job_handlers import ReconcileClaimHandler
from api.services.jobs import JobService
from api.services.reconciliation import RuleReconciler
from api.tests.test_payments import CSV, TIME, setup


class FixtureExtractor:
    def __init__(self, confidence: int = 10000) -> None:
        self.calls = 0
        self.confidence = confidence

    def extract(self, sanitized_png: bytes) -> ReceiptExtraction:
        assert sanitized_png.startswith(b"\x89PNG\r\n\x1a\n")
        self.calls += 1
        return ReceiptExtraction(
            reference="TXN-A1",
            amount_paisa=500000,
            timestamp=TIME,
            sender_last4="1234",
            confidence_bps={
                "reference": self.confidence,
                "amount": 10000,
                "timestamp": 10000,
                "sender": 10000,
            },
        )


@pytest.mark.parametrize(
    "confidence,expected",
    [(10000, PaymentStatus.VERIFIED), (8000, PaymentStatus.UNVERIFIED)],
)
def test_queued_receipt_extraction_binds_uploaded_image_then_runs_real_rules(
    confidence: int, expected: PaymentStatus
) -> None:
    payments, repo, owner, pid = setup()
    payments.reconciler = RuleReconciler()
    jobs = JobService(repo)
    payments.claim_scheduler = jobs.stage_claim_event
    images = EvidenceService(repo, MemoryEvidenceStorage())
    extractor = FixtureExtractor(confidence)
    jobs.handlers[JobKind.EXTRACT_RECEIPT] = ExtractReceiptHandler(
        payments, images, extractor
    )
    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = ReconcileClaimHandler(payments)
    payments.import_statement_csv(owner, "csv", CSV)
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    image = images.upload(owner, "image", synthetic_receipt("A1"), "image/png")
    intake = IntakeService(jobs)
    job = intake.submit(owner, "receipt", order.id, image.id, order.version)
    assert intake.submit(owner, "receipt", order.id, image.id, order.version) == job
    completed = jobs.run_once(owner, job.id, "worker")
    assert completed is not None and completed.status == JobStatus.SUCCEEDED
    assert extractor.calls == 1
    with repo.transaction("seller") as state:
        submission = state.receipt_submissions[job.target_id]
        assert submission.claim_id is not None and submission.version == 2
        claim = state.payment_claims[submission.claim_id]
        assert claim.evidence_id == image.id and claim.evidence_sha256 == image.sha256
    pending = jobs.due_jobs(owner)
    assert len(pending) == 1 and pending[0].kind == JobKind.INVESTIGATE_CLAIM
    jobs.run_once(owner, pending[0].id, "worker")
    assert payments.get_order(owner, order.id).payment_status == expected


def test_receipt_job_rejects_stale_order_before_model_work() -> None:
    payments, repo, owner, pid = setup()
    images = EvidenceService(repo, MemoryEvidenceStorage())
    jobs = JobService(repo)
    extractor = FixtureExtractor()
    jobs.handlers[JobKind.EXTRACT_RECEIPT] = ExtractReceiptHandler(
        payments, images, extractor
    )
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    image = images.upload(owner, "image", synthetic_receipt("A1"), "image/png")
    job = IntakeService(jobs).submit(
        owner, "receipt", order.id, image.id, order.version
    )
    payments.cancel_order(owner, "cancel", order.id, order.version)
    completed = jobs.run_once(owner, job.id, "worker")
    assert completed is not None and completed.status == JobStatus.FAILED
    assert extractor.calls == 0


def test_extraction_cannot_supply_status_actor_or_invalid_confidence() -> None:
    payload = {
        "reference": "TXN-A1",
        "amount_paisa": 500000,
        "timestamp": TIME,
        "confidence_bps": {"reference": 10000, "amount": 10000, "timestamp": 10000},
    }
    for extension in (
        {"payment_status": "VERIFIED"},
        {"seller_id": "other"},
        {"confidence_bps": {"reference": 20000}},
        {"timestamp": TIME.replace(tzinfo=None)},
    ):
        with pytest.raises((ValidationError, DomainError)):
            ReceiptExtraction.model_validate(payload | extension)


def test_match_window_is_loaded_from_seller_settings() -> None:
    from api.domain.backend import BusinessSettings
    from api.services.operations import OperationsService
    from api.tests.test_payments import evidence

    payments, repo, owner, pid = setup()
    payments.reconciler = RuleReconciler()
    OperationsService(repo).update_settings(
        owner, "window", 1, BusinessSettings(match_window_seconds=60)
    )
    payments.import_statement_csv(owner, "csv", CSV)
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(
        owner, "c", order.id, order.version, evidence(ts=TIME + timedelta(seconds=61))
    )
    assert (
        payments.reconcile_claim(owner, "r", claim.id, claim.version).payment_status
        == PaymentStatus.UNVERIFIED
    )


def test_image_messages_bind_customer_order_and_replay_after_extraction() -> None:
    from api.services.graph import GraphService
    from api.services.messages import MessageService
    from api.tests.test_payments import KEY

    payments, repo, owner, pid = setup()
    jobs = JobService(repo)
    images = EvidenceService(repo, MemoryEvidenceStorage())
    messages = MessageService(repo, jobs, demo_enabled=True, intake=IntakeService(jobs))
    messages.open_simulated_conversation(owner, "open", "conversation", "customer")
    messages.open_simulated_conversation(
        owner, "other", "other-conversation", "other-customer"
    )
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    image = images.upload(owner, "image", synthetic_receipt("A1"), "image/png")
    with pytest.raises(DomainError) as wrong_customer:
        messages.ingest_image(
            owner,
            "bad",
            "other-conversation",
            "client",
            order.id,
            image.id,
            order.version,
        )
    assert wrong_customer.value.status == 404
    job = messages.ingest_image(
        owner, "receipt", "conversation", "client", order.id, image.id, order.version
    )
    assert (
        messages.ingest_image(
            owner,
            "receipt",
            "conversation",
            "client",
            order.id,
            image.id,
            order.version,
        )
        == job
    )
    history = messages.list_messages(owner, "conversation")
    assert len(history) == 1 and history[0].type == "image"
    assert history[0].evidence_id == image.id and history[0].run_id == job.id
    graph = GraphService(repo, reference_key=KEY).get_graph(owner, order_id=order.id)
    assert {node.kind for node in graph["nodes"]} >= {
        "message",
        "conversation",
        "receipt",
    }
    with pytest.raises(DomainError) as reused:
        messages.ingest_text(owner, "text", "conversation", "client", "Receipt image")
    assert reused.value.status == 409
    jobs.handlers[JobKind.EXTRACT_RECEIPT] = ExtractReceiptHandler(
        payments, images, FixtureExtractor()
    )
    completed = jobs.run_once(owner, job.id, "worker")
    assert completed is not None and completed.status == JobStatus.SUCCEEDED
    assert (
        messages.ingest_image(
            owner,
            "other-key",
            "conversation",
            "client",
            order.id,
            image.id,
            order.version,
        ).id
        == job.id
    )


def test_recompressed_receipt_matches_perceptual_hash_and_holds_other_reference() -> (
    None
):
    from io import BytesIO

    from PIL import Image

    from api.domain.payments import ClaimInput

    payments, repo, owner, pid = setup()
    images = EvidenceService(repo, MemoryEvidenceStorage())
    original = synthetic_receipt("A1")
    with Image.open(BytesIO(original)) as decoded:
        output = BytesIO()
        decoded.resize((64, 64)).save(output, format="JPEG", quality=95)
    first = images.upload(owner, "image-1", original, "image/png")
    second = images.upload(owner, "image-2", output.getvalue(), "image/jpeg")
    assert first.sha256 != second.sha256
    assert (int(first.dhash, 16) ^ int(second.dhash, 16)).bit_count() <= 4
    orders = [
        payments.confirm_order(
            owner, f"o{i}", f"customer-{i}", [(pid, 1)], PaymentMode.PREPAID
        )
        for i in range(2)
    ]
    for i, image in enumerate((first, second)):
        payments.record_claim(
            owner,
            f"c{i}",
            orders[i].id,
            orders[i].version,
            ClaimInput(f"TXN-{i}", 500000, TIME, image.id, image.sha256),
            require_stored_evidence=True,
        )
    assert all(
        payments.get_order(owner, order.id).payment_status == PaymentStatus.CONFLICT
        for order in orders
    )
