from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import datetime, timedelta
from typing import TypedDict, Unpack

import pytest

from api.demo import synthetic_receipt
from api.domain.jobs import JobFence
from api.domain.models import (
    Actor,
    DomainError,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    Role,
)
from api.domain.payments import ClaimInput, PaymentClaim
from api.repo.codec import decode, encode
from api.repo.memory import MemoryRepository
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.evidence import EvidenceService
from api.services.execution import current_fence
from api.services.payments import PaymentService
from api.services.reconciliation import RuleReconciler
from api.tests.test_payments import CSV, TIME, setup


class ReviewChanges(TypedDict, total=False):
    expected_version: int
    expected_order_version: int
    reason: str
    reference: str
    amount_paisa: int
    timestamp: datetime
    sender_last4: str | None


def flagged() -> tuple[PaymentService, MemoryRepository, Actor, PaymentClaim]:
    payments, repo, owner, pid = setup()
    payments.reconciler = RuleReconciler()
    images = EvidenceService(repo, MemoryEvidenceStorage())
    image = images.upload(owner, "image", synthetic_receipt("REVIEW"), "image/png")
    order = payments.confirm_order(
        owner, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(
        owner,
        "claim",
        order.id,
        order.version,
        ClaimInput(
            "TXN-A1", 500000, TIME, image.id, image.sha256, "1234", True, 8000, "model"
        ),
        require_stored_evidence=True,
    )
    return payments, repo, owner, claim


def review(
    payments: PaymentService,
    owner: Actor,
    claim: PaymentClaim,
    **changes: Unpack[ReviewChanges],
) -> PaymentClaim:
    return payments.review_claim(
        owner,
        "review",
        claim.id,
        expected_version=changes.get("expected_version", claim.version),
        expected_order_version=changes.get(
            "expected_order_version", payments.get_order(owner, claim.order_id).version
        ),
        reason=changes.get(
            "reason", "Checked receipt fields against merchant statement"
        ),
        reference=changes.get("reference", "TXN-A1"),
        amount_paisa=changes.get("amount_paisa", 500000),
        timestamp=changes.get("timestamp", TIME),
        sender_last4=changes.get("sender_last4", "1234"),
    )


def test_review_retains_extraction_and_requires_ledger_and_separate_dispatch_approval() -> (
    None
):
    payments, repo, owner, old = flagged()
    new = review(payments, owner, old)
    assert (
        new.id != old.id
        and new.reviewed_from == old.id
        and new.reviewed_by == owner.uid
    )
    assert new.sender_source == "human" and not new.advisory_hold
    assert repo.run(owner.seller_id, lambda u: u.get_claim(old.id)) == old
    assert decode(type(new), encode(new)) == new
    payments.reconcile_claim(owner, "no-record", new.id, new.version)
    assert (
        payments.get_order(owner, old.order_id).payment_status
        == PaymentStatus.UNVERIFIED
    )
    payments.import_statement_csv(owner, "csv", CSV)
    current = repo.run(owner.seller_id, lambda u: u.get_claim(new.id))
    assert current is not None
    order = payments.reconcile_claim(owner, "matched", new.id, current.version)
    assert order.payment_status == PaymentStatus.VERIFIED
    assert (
        repo.run(owner.seller_id, lambda u: u.find_approval(order.id, order.version))
        is None
    )
    with repo.transaction(owner.seller_id) as state:
        assert len(state.allocations) == 1
        assert all(a.kind == "override" for a in state.approvals.values())
    with pytest.raises(DomainError):
        payments.dispatch_simulated(
            owner, "without-dispatch-approval", order.id, order.version
        )
    approved = payments.approve_dispatch(
        owner, "human-dispatch-approval", order.id, order.version
    )
    dispatched = payments.dispatch_simulated(
        owner, "dispatch", order.id, approved.version
    )
    assert dispatched.status == OrderStatus.DISPATCHED


@pytest.mark.parametrize(
    "changes,code",
    [
        ({"reason": " "}, "invalid_reason"),
        ({"expected_version": 999}, "stale_version"),
        ({"expected_order_version": 999}, "stale_version"),
    ],
)
def test_review_rejects_invalid_reason_or_stale_versions(
    changes: ReviewChanges, code: str
) -> None:
    payments, repo, owner, old = flagged()
    with pytest.raises(DomainError) as error:
        review(payments, owner, old, **changes)
    assert error.value.code == code
    assert repo.run(owner.seller_id, lambda u: u.get_claim(old.id)) == old


def test_review_is_owner_only_and_forbidden_to_workers_and_other_tenants() -> None:
    payments, repo, owner, old = flagged()
    repo.seed_member(owner.seller_id, "staff", Role.STAFF)
    with pytest.raises(DomainError):
        review(payments, Actor("staff", owner.seller_id, Role.STAFF), old)
    token = current_fence.set(JobFence(owner.seller_id, "job", "lease"))
    try:
        with pytest.raises(DomainError) as error:
            review(payments, owner, old)
        assert error.value.code == "human_required"
    finally:
        current_fence.reset(token)
    repo.seed_member("other", owner.uid, Role.OWNER)
    with pytest.raises(DomainError):
        review(payments, replace(owner, seller_id="other"), old)


def test_review_retry_does_not_create_another_claim_or_approval() -> None:
    payments, repo, owner, old = flagged()
    version = payments.get_order(owner, old.order_id).version
    first = review(payments, owner, old, expected_order_version=version)
    assert review(payments, owner, old, expected_order_version=version) == first
    with repo.transaction(owner.seller_id) as state:
        assert len(state.payment_claims) == 2 and len(state.approvals) == 1


@pytest.mark.parametrize(
    "changes", [{"amount_paisa": 123}, {"timestamp": TIME + timedelta(days=2)}]
)
def test_human_review_does_not_bypass_financial_matching(
    changes: ReviewChanges,
) -> None:
    payments, _, owner, old = flagged()
    payments.import_statement_csv(owner, "csv", CSV)
    reviewed = review(payments, owner, old, **changes)
    order = payments.reconcile_claim(owner, "check", reviewed.id, reviewed.version)
    assert order.payment_status != PaymentStatus.VERIFIED


def test_review_keeps_duplicate_evidence_on_other_orders_in_conflict() -> None:
    payments, repo, owner, old = flagged()
    with repo.transaction(owner.seller_id) as state:
        pid = next(iter(state.products))
    other = payments.confirm_order(
        owner, "other-order", "other-customer", [(pid, 1)], PaymentMode.PREPAID
    )
    payments.record_claim(
        owner,
        "duplicate",
        other.id,
        other.version,
        ClaimInput(
            "TXN-A1",
            old.amount_paisa,
            old.ts,
            old.evidence_id,
            old.evidence_sha256,
            "1234",
            False,
            None,
            "human",
        ),
        require_stored_evidence=True,
    )
    payments.import_statement_csv(owner, "csv", CSV)
    original = repo.run(owner.seller_id, lambda u: u.get_claim(old.id))
    assert original is not None
    new = review(payments, owner, original)
    order = payments.reconcile_claim(owner, "check-duplicate", new.id, new.version)
    assert order.payment_status == PaymentStatus.CONFLICT
    with repo.transaction(owner.seller_id) as state:
        assert not state.allocations


def test_review_queue_failure_rolls_back_attestation_claim_and_order() -> None:
    payments, repo, owner, old = flagged()
    before = payments.get_order(owner, old.order_id)

    def fail(*args: object) -> None:
        raise DomainError("queue_full", "Synthetic queue limit", 429)

    payments.claim_scheduler = fail
    with pytest.raises(DomainError):
        review(payments, owner, old)
    assert payments.get_order(owner, old.order_id) == before
    with repo.transaction(owner.seller_id) as state:
        assert len(state.payment_claims) == 1 and not state.approvals


def test_concurrent_reviews_can_create_only_one_current_attestation() -> None:
    payments, repo, owner, old = flagged()
    version = payments.get_order(owner, old.order_id).version

    def attempt(index: int) -> bool:
        try:
            payments.review_claim(
                owner,
                f"review-{index}",
                old.id,
                expected_version=old.version,
                expected_order_version=version,
                reason="Reviewed observations",
                reference="TXN-A1",
                amount_paisa=500000,
                timestamp=TIME,
                sender_last4="1234",
            )
            return True
        except DomainError:
            return False

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sum(pool.map(attempt, range(2))) == 1
    with repo.transaction(owner.seller_id) as state:
        assert len(state.payment_claims) == 2 and len(state.approvals) == 1
