"""Offline gateway tests. No test uses cloud credentials or a paid model."""

import json
from collections.abc import Iterator
from typing import Any

import pytest

from api.domain.jobs import JobFence, JobKind, JobStatus
from api.domain.models import DomainError
from api.llm.gateway import (
    GeminiGateway,
    GeminiReceiptExtractor,
    GeminiVoiceTranscriber,
)
from api.services.execution import current_fence
from api.services.jobs import NeedsHumanJobError
from api.tests.test_jobs import setup


class Transport:
    def __init__(self, payload: dict[str, object]) -> None:
        self.payload = payload
        self.calls: list[dict[str, Any]] = []

    def generate(
        self, system: str, parts: list[dict[str, object]], schema: dict[str, object]
    ) -> bytes:
        self.calls.append({"system": system, "parts": parts, "schema": schema})
        return json.dumps(self.payload).encode()


def receipt(**changes: object) -> dict[str, object]:
    return {
        "readable": True,
        "reference": "SYNTHETIC-1",
        "amount_rupees": "1,500.29",
        "timestamp": "2026-12-03T10:00:00+05:00",
        "sender_last4": None,
        "reference_confidence": 9900,
        "amount_confidence": 9900,
        "timestamp_confidence": 9900,
        "sender_confidence": 0,
        "advisory_signals": [],
        **changes,
    }


@pytest.fixture
def leased() -> Iterator[tuple[GeminiGateway, Transport]]:
    jobs, _, repo, actor, clock, _cid = setup()
    job = repo.run(
        actor.seller_id,
        lambda uow: jobs.stage_job(
            uow, actor, "receipt-job", JobKind.EXTRACT_RECEIPT, "submission", 1
        ),
    )
    running = jobs.lease(actor, job.id, "worker")
    assert running is not None and running.lease_token is not None
    transport = Transport(receipt())
    gateway = GeminiGateway(repo, transport, clock=clock, daily_calls=2)
    token = current_fence.set(JobFence(actor.seller_id, job.id, running.lease_token))
    try:
        yield gateway, transport
    finally:
        current_fence.reset(token)


def test_receipt_converts_observed_rupees_with_deterministic_code(
    leased: tuple[GeminiGateway, Transport],
) -> None:
    gateway, transport = leased
    result = GeminiReceiptExtractor(gateway).extract(b"\x89PNG\r\n\x1a\nsynthetic")
    assert result.amount_paisa == 150029
    assert result.reference == "SYNTHETIC-1"
    assert result.timestamp.utcoffset() is not None
    assert "synthetic" not in transport.calls[0]["system"]
    assert "tools" not in transport.calls[0]


@pytest.mark.parametrize(
    "changes",
    [
        {"readable": False},
        {"reference": None},
        {"timestamp": "2026-12-03T10:00:00"},
        {"payment_status": "VERIFIED"},
        {"amount_rupees": "1e6"},
        {"reference_confidence": True},
    ],
)
def test_unreadable_or_invalid_model_output_requires_human_review(
    leased: tuple[GeminiGateway, Transport], changes: dict[str, object]
) -> None:
    gateway, transport = leased
    transport.payload = receipt(**changes)
    with pytest.raises(NeedsHumanJobError):
        GeminiReceiptExtractor(gateway).extract(b"\x89PNG\r\n\x1a\nsynthetic")


def test_budget_is_reserved_before_every_attempt_including_invalid_output(
    leased: tuple[GeminiGateway, Transport],
) -> None:
    gateway, transport = leased
    transport.payload = receipt(readable=False)
    for _ in range(2):
        with pytest.raises(NeedsHumanJobError):
            GeminiReceiptExtractor(gateway).extract(b"\x89PNG\r\n\x1a\nsynthetic")
    with pytest.raises(NeedsHumanJobError):
        GeminiReceiptExtractor(gateway).extract(b"\x89PNG\r\n\x1a\nsynthetic")
    assert len(transport.calls) == 2


def test_gateway_needs_a_current_fenced_worker(
    leased: tuple[GeminiGateway, Transport],
) -> None:
    gateway, transport = leased
    token = current_fence.set(None)
    try:
        with pytest.raises(DomainError):
            GeminiReceiptExtractor(gateway).extract(b"\x89PNG\r\n\x1a\nsynthetic")
    finally:
        current_fence.reset(token)
    assert not transport.calls


def test_budget_is_shared_by_gateway_instances_and_revoked_jobs_cannot_spend(
    leased: tuple[GeminiGateway, Transport],
) -> None:
    gateway, transport = leased
    other = GeminiGateway(gateway.repo, transport, clock=gateway.clock, daily_calls=2)
    image = b"\x89PNG\r\n\x1a\nsynthetic"
    GeminiReceiptExtractor(gateway).extract(image)
    GeminiReceiptExtractor(other).extract(image)
    with pytest.raises(NeedsHumanJobError):
        GeminiReceiptExtractor(other).extract(image)
    assert len(transport.calls) == 2
    fence = current_fence.get()
    assert fence is not None
    stale = current_fence.set(JobFence(fence.seller_id, fence.job_id, "invalid-token"))
    try:
        with pytest.raises(DomainError):
            GeminiReceiptExtractor(other).extract(image)
    finally:
        current_fence.reset(stale)
    assert len(transport.calls) == 2


def test_wrong_job_kind_cannot_invoke_another_model_adapter(
    leased: tuple[GeminiGateway, Transport],
) -> None:
    gateway, transport = leased
    with pytest.raises(DomainError):
        GeminiVoiceTranscriber(gateway).transcribe(b"RIFFsynthetic")
    assert not transport.calls


def test_uncertain_extraction_sets_waiting_human_without_a_claim() -> None:
    jobs, _payments, _repo, actor, _, cid = setup()

    class Unreadable:
        def execute(self, *args: object) -> None:
            raise NeedsHumanJobError()

    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = Unreadable()  # type: ignore[assignment]
    job = jobs.enqueue_reinvestigation(actor, "queue", cid, 1)
    completed = jobs.run_once(actor, job.id, "worker")
    assert completed is not None and completed.status == JobStatus.WAITING_HUMAN
    assert completed.error_code == "needs_human"


@pytest.mark.parametrize("merchant_record", [False, True])
def test_gateway_receipt_pipeline_needs_ledger_and_human_approval(
    merchant_record: bool,
) -> None:
    from api.ai_contracts import ExtractReceiptHandler
    from api.demo import synthetic_receipt
    from api.domain.models import PaymentMode, PaymentStatus
    from api.security.evidence_storage import MemoryEvidenceStorage
    from api.services.evidence import EvidenceService
    from api.services.intake import IntakeService
    from api.services.job_handlers import ReconcileClaimHandler
    from api.services.jobs import JobService
    from api.services.reconciliation import RuleReconciler
    from api.tests.test_payments import CSV, TIME
    from api.tests.test_payments import setup as payment_setup
    from api.worker import tick

    payments, repo, actor, pid = payment_setup()
    payments.reconciler = RuleReconciler()
    jobs = JobService(repo, clock=payments.clock)
    images = EvidenceService(repo, MemoryEvidenceStorage())
    transport = Transport(
        receipt(
            reference="TXN-A1",
            amount_rupees="5000",
            timestamp=TIME.isoformat(),
            sender_last4="1234",
            sender_confidence=9900,
        )
    )
    gateway = GeminiGateway(repo, transport, clock=payments.clock)
    jobs.handlers[JobKind.EXTRACT_RECEIPT] = ExtractReceiptHandler(
        payments, images, GeminiReceiptExtractor(gateway)
    )
    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = ReconcileClaimHandler(payments)
    payments.claim_scheduler = jobs.stage_claim_event
    if merchant_record:
        payments.import_statement_csv(actor, "csv", CSV)
    order = payments.confirm_order(
        actor, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    image = images.upload(actor, "upload", synthetic_receipt("TXN-A1"), "image/png")
    IntakeService(jobs).submit(actor, "receipt", order.id, image.id, order.version)
    tick(jobs, payments, actor, limit=1)
    assert payments.get_order(actor, order.id).payment_status != PaymentStatus.VERIFIED
    tick(jobs, payments, actor, limit=1)
    verified = payments.get_order(actor, order.id)
    assert verified.payment_status == (
        PaymentStatus.VERIFIED if merchant_record else PaymentStatus.UNVERIFIED
    )
    with pytest.raises(DomainError):
        payments.dispatch_simulated(actor, "dispatch", order.id, verified.version)
    assert len(transport.calls) == 1
    assert repo.run(actor.seller_id, lambda uow: uow.get_queue_size()) == (
        0 if merchant_record else 1
    )
