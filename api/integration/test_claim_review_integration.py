import pytest

from api.demo import synthetic_receipt
from api.domain.models import PaymentMode, PaymentStatus
from api.domain.payments import ClaimInput
from api.integration.test_job_outbox_integration import environment
from api.repo.firestore import FirestoreRepository
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.evidence import EvidenceService
from api.services.reconciliation import RuleReconciler


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_review_provenance_and_atomic_job_persist_across_worker_restart(
    storage: str,
) -> None:
    jobs, payments, repo, owner, clock, existing = environment(storage)
    try:
        jobs.run_once(owner, existing.id, "worker")
        payments.reconciler = RuleReconciler()
        image = EvidenceService(repo, MemoryEvidenceStorage()).upload(
            owner, "image", synthetic_receipt("REVIEW"), "image/png"
        )
        product = payments.create_product(
            owner, "new-product", "Review test", 500000, 470000, 1
        )
        order = payments.confirm_order(
            owner,
            "new-order",
            "review-customer",
            [(product.id, 1)],
            PaymentMode.PREPAID,
        )
        old = payments.record_claim(
            owner,
            "flagged",
            order.id,
            order.version,
            ClaimInput(
                "REVIEW-NEW",
                500000,
                clock.now(),
                image.id,
                image.sha256,
                "1234",
                True,
                8000,
                "model",
            ),
            require_stored_evidence=True,
        )
        for job in jobs.due_jobs(owner):
            jobs.run_once(owner, job.id, "worker")
        old = repo.run(owner.seller_id, lambda u: u.get_claim(old.id))  # type: ignore[assignment]
        assert old is not None
        payments.import_statement_csv(
            owner,
            "review-csv",
            "reference,amount,timestamp,sender_last4\nREVIEW-NEW,5000,2026-12-01T12:00:00+05:00,1234\n",
        )
        new = payments.review_claim(
            owner,
            "review",
            old.id,
            expected_version=old.version,
            expected_order_version=payments.get_order(owner, order.id).version,
            reason="Checked merchant fields",
            reference="REVIEW-NEW",
            amount_paisa=500000,
            timestamp=clock.now(),
            sender_last4="1234",
        )
        saved = repo.run(owner.seller_id, lambda u: u.get_claim(new.id))
        assert saved == new and saved.reviewed_from == old.id
        assert repo.run(owner.seller_id, lambda u: u.get_claim(old.id)) == old
        for job in jobs.due_jobs(owner):
            jobs.run_once(owner, job.id, "restarted-worker")
        result = payments.get_order(owner, order.id)
        assert result.payment_status == PaymentStatus.VERIFIED
        assert (
            repo.run(
                owner.seller_id, lambda u: u.find_approval(order.id, result.version)
            )
            is None
        )
    finally:
        if isinstance(repo, FirestoreRepository):
            repo.client.close()
