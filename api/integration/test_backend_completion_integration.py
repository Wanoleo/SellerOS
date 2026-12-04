import pytest

from api.domain.models import Actor, DomainError, PaymentMode, PaymentStatus, Role
from api.domain.payments import ClaimInput
from api.integration.test_payment_ledger_integration import KEY, TIME, environment
from api.services.insights import InsightService
from api.services.operations import OperationsService
from api.services.reconciliation import RuleReconciler
from api.services.statement_csv import ParsedRow


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_sms_findings_drafts_and_sequence_repository_parity(storage: str) -> None:
    payments, repo, actor, pid = environment(storage)
    payments.reconciler = RuleReconciler()
    ops = OperationsService(repo, reference_key=KEY, demo_enabled=True)
    cursor = ops.activity(actor)[-1].sequence
    proposal = ops.propose_statement(
        actor, "sms", (ParsedRow("TXN-SMS", 500000, TIME, "1234"),)
    )
    order = payments.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(
        actor,
        "claim",
        order.id,
        order.version,
        ClaimInput("TXN-SMS", 500000, TIME, "receipt", "a" * 64, "1234"),
    )
    assert (
        payments.reconcile_claim(actor, "held", claim.id, claim.version).payment_status
        == PaymentStatus.UNVERIFIED
    )
    draft = ops.list_drafts(actor)[0]
    assert (
        ops.approve_draft(actor, "approve-message", draft.id, draft.version).status
        == "sent"
    )
    assert (
        repo.run(
            actor.seller_id, lambda uow: uow.get_statement_row(proposal.rows[0].id)
        )
        is None
    )
    imported = ops.confirm_statement(actor, "confirm", proposal.id, proposal.version)
    assert imported.source == "sms" and imported.imported_rows == 1
    current = repo.run(actor.seller_id, lambda uow: uow.get_claim(claim.id))
    assert current is not None
    assert (
        payments.reconcile_claim(
            actor, "paid", current.id, current.version
        ).payment_status
        == PaymentStatus.VERIFIED
    )
    facts = repo.run(
        actor.seller_id, lambda uow: uow.investigations_for_claim(claim.id)
    )
    assert {fact.status for fact in facts} == {"UNVERIFIED", "VERIFIED"}
    events = ops.activity(actor, cursor)
    assert [event.sequence for event in events] == sorted(
        {event.sequence for event in events}
    )
    assert ops.activity(actor, events[-1].sequence) == []
    with pytest.raises(DomainError):
        ops.activity(Actor(actor.uid, "other-" + actor.seller_id, Role.OWNER))


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_cost_snapshot_fulfillment_and_metrics_repository_parity(storage: str) -> None:
    payments, repo, actor, _ = environment(storage)
    ops, insights = OperationsService(repo, demo_enabled=True), InsightService(repo)
    product = payments.create_product(
        actor,
        "costed",
        "Synthetic costed box",
        500000,
        470000,
        3,
        unit_cost_paisa=350000,
    )
    order = payments.confirm_order(
        actor, "o", "customer", [(product.id, 1)], PaymentMode.COD
    )
    approved = payments.approve_dispatch(actor, "approve", order.id, order.version)
    dispatched = payments.dispatch_simulated(
        actor, "dispatch", order.id, approved.version
    )
    delivered = ops.mark_delivered(actor, "deliver", order.id, dispatched.version)
    assert delivered.status.value == "DELIVERED"
    assert insights.metrics(actor)["profit_paisa"] == 150000
    assert insights.metrics(actor)["fulfilled_revenue_paisa"] == 500000
    assert ops.get_shipment(actor, order.id)["simulated"] is True


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_receipt_submission_extraction_and_claim_are_atomic(storage: str) -> None:
    from api.ai_contracts import ExtractReceiptHandler
    from api.demo import synthetic_receipt
    from api.domain.jobs import JobKind, JobStatus
    from api.security.evidence_storage import MemoryEvidenceStorage
    from api.services.evidence import EvidenceService
    from api.services.intake import IntakeService
    from api.services.jobs import JobService
    from api.tests.test_receipt_intake import FixtureExtractor

    payments, repo, actor, pid = environment(storage)
    jobs = JobService(repo)
    images = EvidenceService(repo, MemoryEvidenceStorage())
    jobs.handlers[JobKind.EXTRACT_RECEIPT] = ExtractReceiptHandler(
        payments, images, FixtureExtractor()
    )
    order = payments.confirm_order(
        actor, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    image = images.upload(actor, "image", synthetic_receipt("A1"), "image/png")
    job = IntakeService(jobs).submit(actor, "submit", order.id, image.id, order.version)
    result = jobs.run_once(actor, job.id, "worker")
    assert result is not None and result.status == JobStatus.SUCCEEDED
    submission = repo.run(
        actor.seller_id, lambda uow: uow.get_receipt_submission(job.target_id)
    )
    assert submission is not None and submission.claim_id == result.result_ref
    claim = repo.run(
        actor.seller_id, lambda uow: uow.get_claim(result.result_ref or "missing")
    )
    assert claim is not None and claim.evidence_sha256 == image.sha256
    assert (
        payments.get_order(actor, order.id).evidence_version == claim.evidence_version
    )
