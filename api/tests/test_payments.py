from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import TypedDict, Unpack

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from api.domain.models import (
    Actor,
    DomainError,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    Role,
)
from api.domain.payments import (
    ClaimInput,
    ReconciliationContext,
    ReconciliationDecision,
)
from api.domain.state import allocation_invariant
from api.repo.memory import MemoryRepository
from api.services.payments import PaymentService

KEY = b"synthetic-reference-key-for-tests-only"
TIME = datetime(2026, 12, 1, 7, tzinfo=UTC)
CSV = (
    "txn_id,amount,timestamp,sender_last4\nTXN-A1,5000,2026-12-01T12:00:00+05:00,1234\n"
)


class AlwaysApprove:
    """Deliberately naive stand-in: ledger guards must still reject unsafe cases."""

    def evaluate(self, context: ReconciliationContext) -> ReconciliationDecision:
        return ReconciliationDecision(PaymentStatus.VERIFIED, ("R1",))


def setup(engine: bool = True) -> tuple[PaymentService, MemoryRepository, Actor, str]:
    repo = MemoryRepository()
    repo.seed_member("seller", "owner", Role.OWNER)
    actor = Actor("owner", "seller", Role.OWNER)
    service = PaymentService(
        repo,
        reference_key=KEY,
        reconciler=AlwaysApprove() if engine else None,
        demo_enabled=True,
    )
    p = service.create_product(actor, "p", "Box", 500000, 470000, 5)
    return service, repo, actor, p.id


class EvidenceChanges(TypedDict, total=False):
    reference: str
    amount_paisa: int
    ts: datetime
    evidence_id: str
    evidence_sha256: str
    sender_last4: str | None
    advisory_hold: bool


def evidence(**changes: Unpack[EvidenceChanges]) -> ClaimInput:
    return replace(
        ClaimInput(
            "TXN-A1",
            500000,
            TIME,
            "evidence-one",
            "a" * 64,
            "1234",
            sender_source="human",
        ),
        **changes,
    )


def test_verified_allocation_approval_and_dispatch() -> None:
    service, repo, actor, pid = setup()
    service.import_statement_csv(actor, "csv", CSV)
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "claim", order.id, order.version, evidence())
    paid = service.reconcile_claim(actor, "investigate", claim.id, claim.version)
    assert paid.payment_status == PaymentStatus.VERIFIED
    assert paid.status == OrderStatus.READY_FOR_APPROVAL
    assert (
        service.reconcile_claim(actor, "investigate", claim.id, claim.version) == paid
    )
    with repo.transaction("seller") as data:
        assert len(data.allocations) == 1
        assert allocation_invariant(data)
        assert data.payment_claims[claim.id].status == PaymentStatus.VERIFIED
    approved = service.approve_dispatch(actor, "approve", paid.id, paid.version)
    service.dispatch_simulated(actor, "dispatch", paid.id, approved.version)


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        ({"reference": "MISSING"}, PaymentStatus.UNVERIFIED),
        ({"amount_paisa": 400000}, PaymentStatus.CONFLICT),
        ({"sender_last4": "9999"}, PaymentStatus.CONFLICT),
        ({"ts": TIME + timedelta(days=2)}, PaymentStatus.UNVERIFIED),
        ({"advisory_hold": True}, PaymentStatus.UNVERIFIED),
    ],
)
def test_engine_cannot_bypass_safety_checks(
    changes: EvidenceChanges, expected: PaymentStatus
) -> None:
    service, repo, actor, pid = setup()
    service.import_statement_csv(actor, "csv", CSV)
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(
        actor, "claim", order.id, order.version, evidence(**changes)
    )
    held = service.reconcile_claim(actor, "investigate", claim.id, claim.version)
    assert held.payment_status == expected and held.status == OrderStatus.HELD
    with repo.transaction("seller") as data:
        assert not data.allocations


def test_duplicate_claim_invalidates_prior_approval() -> None:
    service, repo, actor, pid = setup()
    service.import_statement_csv(actor, "csv", CSV)
    one = service.confirm_order(
        actor, "o1", "customer-one", [(pid, 1)], PaymentMode.PREPAID
    )
    first = service.record_claim(actor, "c1", one.id, one.version, evidence())
    paid = service.reconcile_claim(actor, "r1", first.id, first.version)
    approved = service.approve_dispatch(actor, "approve", paid.id, paid.version)
    two = service.confirm_order(
        actor, "o2", "customer-two", [(pid, 1)], PaymentMode.PREPAID
    )
    second = service.record_claim(actor, "c2", two.id, two.version, evidence())
    assert service.get_order(actor, one.id).payment_status == PaymentStatus.CONFLICT
    with pytest.raises(DomainError):
        service.dispatch_simulated(actor, "dispatch", one.id, approved.version)
    held = service.reconcile_claim(actor, "r2", second.id, second.version)
    assert held.payment_status == PaymentStatus.CONFLICT
    with repo.transaction("seller") as data:
        assert len(data.allocations) == 1
        assert allocation_invariant(data)


def test_reused_image_with_different_reference_holds_both_orders() -> None:
    service, _, actor, pid = setup()
    one = service.confirm_order(
        actor, "o1", "customer-one", [(pid, 1)], PaymentMode.PREPAID
    )
    two = service.confirm_order(
        actor, "o2", "customer-two", [(pid, 1)], PaymentMode.PREPAID
    )
    service.record_claim(actor, "c1", one.id, one.version, evidence())
    second = service.record_claim(
        actor, "c2", two.id, two.version, evidence(reference="TXN-B2")
    )
    assert service.get_order(actor, one.id).payment_status == PaymentStatus.CONFLICT
    assert second.status == PaymentStatus.CONFLICT


def test_repeated_reconciliation_allocates_once() -> None:
    service, repo, actor, pid = setup()
    service.import_statement_csv(actor, "csv", CSV)
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "claim", order.id, order.version, evidence())
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(
            pool.map(
                lambda _: service.reconcile_claim(
                    actor, "same", claim.id, claim.version
                ),
                range(20),
            )
        )
    assert all(r.payment_status == PaymentStatus.VERIFIED for r in results)
    with repo.transaction("seller") as data:
        assert len(data.allocations) == 1
        assert len([e for e in data.audit if e.action == "payment.verified"]) == 1


def test_missing_engine_stays_held_and_no_allocation() -> None:
    service, repo, actor, pid = setup(engine=False)
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "claim", order.id, order.version, evidence())
    with pytest.raises(DomainError) as caught:
        service.reconcile_claim(actor, "r", claim.id, claim.version)
    assert caught.value.status == 503
    with repo.transaction("seller") as data:
        assert not data.allocations


def test_stale_version_or_foreign_membership_rejected() -> None:
    service, _, actor, pid = setup()
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "claim", order.id, order.version, evidence())
    for who, version in (
        (actor, 99),
        (Actor("stranger", "seller", Role.OWNER), claim.version),
    ):
        with pytest.raises(DomainError):
            service.reconcile_claim(who, "r", claim.id, version)


def test_failure_after_staged_allocation_rolls_back() -> None:
    from unittest.mock import patch

    from api.repo.memory import MemoryUnitOfWork

    service, repo, actor, pid = setup()
    service.import_statement_csv(actor, "csv", CSV)
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "claim", order.id, order.version, evidence())
    with (
        patch.object(
            MemoryUnitOfWork,
            "append_audit",
            side_effect=RuntimeError("synthetic failure"),
        ),
        pytest.raises(RuntimeError),
    ):
        service.reconcile_claim(actor, "r", claim.id, claim.version)
    with repo.transaction("seller") as data:
        assert not data.allocations
        assert data.orders[order.id].payment_status != PaymentStatus.VERIFIED


class ResolveSender:
    def evaluate(self, context: ReconciliationContext) -> ReconciliationDecision:
        return ReconciliationDecision(PaymentStatus.VERIFIED, ("R1", "R9"))


def test_unique_sender_resolution_preserves_winner_when_loser_rechecked() -> None:
    service, repo, actor, pid = setup()
    service.reconciler = ResolveSender()
    service.import_statement_csv(actor, "csv", CSV)
    one = service.confirm_order(actor, "o1", "one", [(pid, 1)], PaymentMode.PREPAID)
    two = service.confirm_order(actor, "o2", "two", [(pid, 1)], PaymentMode.PREPAID)
    c1 = service.record_claim(
        actor, "c1", one.id, one.version, evidence(sender_last4=None)
    )
    service.record_claim(actor, "c2", two.id, two.version, evidence(sender_last4=None))
    current = service.get_order(actor, two.id)
    proof = service.record_claim(
        actor,
        "proof",
        two.id,
        current.version,
        evidence(
            sender_last4="1234", evidence_id="new-proof", evidence_sha256="b" * 64
        ),
    )
    winner = service.reconcile_claim(actor, "winner", proof.id, proof.version)
    assert winner.payment_status == PaymentStatus.VERIFIED
    with repo.transaction("seller") as data:
        loser = data.payment_claims[c1.id]
    service.reconcile_claim(actor, "loser", loser.id, loser.version)
    assert service.get_order(actor, two.id).payment_status == PaymentStatus.VERIFIED
    with repo.transaction("seller") as data:
        assert len(data.allocations) == 1 and allocation_invariant(data)
        assert next(iter(data.allocations.values())).order_id == two.id


def test_ambiguous_sender_is_never_resolved() -> None:
    service, repo, actor, pid = setup()
    service.reconciler = ResolveSender()
    service.import_statement_csv(actor, "csv", CSV)
    first = service.confirm_order(actor, "o1", "one", [(pid, 1)], PaymentMode.PREPAID)
    second = service.confirm_order(actor, "o2", "two", [(pid, 1)], PaymentMode.PREPAID)
    service.record_claim(actor, "c1", first.id, first.version, evidence())
    claim = service.record_claim(actor, "c2", second.id, second.version, evidence())
    held = service.reconcile_claim(actor, "r", claim.id, claim.version)
    assert held.payment_status == PaymentStatus.CONFLICT
    with repo.transaction("seller") as data:
        assert not data.allocations


def test_reconciliation_never_transfers_an_existing_allocation() -> None:
    service, repo, actor, pid = setup()
    service.import_statement_csv(actor, "csv", CSV)
    one = service.confirm_order(actor, "o1", "one", [(pid, 1)], PaymentMode.PREPAID)
    c1 = service.record_claim(
        actor, "c1", one.id, one.version, evidence(sender_last4=None)
    )
    service.reconcile_claim(actor, "r1", c1.id, c1.version)
    service.reconciler = ResolveSender()
    two = service.confirm_order(actor, "o2", "two", [(pid, 1)], PaymentMode.PREPAID)
    claim = service.record_claim(actor, "c2", two.id, two.version, evidence())
    held = service.reconcile_claim(actor, "r2", claim.id, claim.version)
    assert held.payment_status == PaymentStatus.CONFLICT
    with repo.transaction("seller") as data:
        assert len(data.allocations) == 1
        assert next(iter(data.allocations.values())).order_id == one.id


def test_stale_evidence_cannot_verify_old_claim() -> None:
    service, _, actor, pid = setup()
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    old = service.record_claim(actor, "old", order.id, order.version, evidence())
    current = service.get_order(actor, order.id)
    service.record_claim(
        actor,
        "new",
        order.id,
        current.version,
        evidence(evidence_id="new", evidence_sha256="b" * 64),
    )
    with pytest.raises(DomainError) as stale:
        service.reconcile_claim(actor, "r", old.id, old.version)
    assert stale.value.code == "stale_evidence"


def test_same_evidence_registration_and_paid_recheck_do_not_duplicate_audits() -> None:
    service, repo, actor, pid = setup()
    service.import_statement_csv(actor, "csv", CSV)
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "c1", order.id, order.version, evidence())
    current = service.get_order(actor, order.id)
    assert (
        service.record_claim(actor, "c2", order.id, current.version, evidence())
        == claim
    )
    paid = service.reconcile_claim(actor, "r1", claim.id, claim.version)
    with repo.transaction("seller") as data:
        current_claim = data.payment_claims[claim.id]
        audit_count = len(data.audit)
    assert service.reconcile_claim(actor, "r2", claim.id, current_claim.version) == paid
    with repo.transaction("seller") as data:
        assert len(data.audit) == audit_count
        assert len(data.allocations) == 1


def test_declining_reconciler_cannot_be_overridden_by_matching_row() -> None:
    class Decline:
        def evaluate(self, context: ReconciliationContext) -> ReconciliationDecision:
            return ReconciliationDecision(PaymentStatus.UNVERIFIED, ("R6",))

    service, repo, actor, pid = setup()
    service.reconciler = Decline()
    service.import_statement_csv(actor, "csv", CSV)
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "c", order.id, order.version, evidence())
    result = service.reconcile_claim(actor, "r", claim.id, claim.version)
    assert result.payment_status == PaymentStatus.UNVERIFIED
    with repo.transaction("seller") as data:
        assert not data.allocations


@settings(max_examples=25, deadline=None)
@given(
    senders=st.lists(st.sampled_from([None, "1234", "9999"]), min_size=1, max_size=5)
)
def test_generated_duplicate_sequences_conserve_funds(
    senders: list[str | None],
) -> None:
    service, repo, actor, pid = setup()
    service.reconciler = ResolveSender()
    service.import_statement_csv(actor, "csv", CSV)
    claims = []
    for i, sender in enumerate(senders):
        order = service.confirm_order(
            actor, f"o-{i}", f"customer-{i}", [(pid, 1)], PaymentMode.PREPAID
        )
        claims.append(
            service.record_claim(
                actor, f"c-{i}", order.id, order.version, evidence(sender_last4=sender)
            )
        )
    for i, claim in enumerate(claims):
        with repo.transaction("seller") as state:
            current = state.payment_claims[claim.id]
        assert current is not None
        service.reconcile_claim(actor, f"r-{i}", current.id, current.version)
        with repo.transaction("seller") as data:
            assert allocation_invariant(data)
            assert len(data.allocations) <= 1
            assert sum(a.amount_paisa for a in data.allocations.values()) <= 500000


def test_claim_cannot_be_reconciled_from_another_tenant() -> None:
    service, repo, actor, pid = setup()
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "c", order.id, order.version, evidence())
    repo.seed_member("seller-b", "other", Role.OWNER)
    with pytest.raises(DomainError) as missing:
        service.reconcile_claim(
            Actor("other", "seller-b", Role.OWNER), "r", claim.id, claim.version
        )
    assert missing.value.status == 404


def test_missing_confirmed_source_blocks_verification() -> None:
    service, repo, actor, pid = setup()
    service.import_statement_csv(actor, "csv", CSV)
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "c", order.id, order.version, evidence())
    with repo.transaction("seller") as data:
        data.statement_imports.clear()
    assert (
        service.reconcile_claim(actor, "r", claim.id, claim.version).payment_status
        == PaymentStatus.UNVERIFIED
    )
    with repo.transaction("seller") as data:
        assert not data.allocations


def test_claim_codec_and_immutable_evidence() -> None:
    from api.domain.payments import PaymentClaim
    from api.repo.codec import decode, decode_result, encode, encode_result

    service, repo, actor, pid = setup()
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "c", order.id, order.version, evidence())
    assert decode(PaymentClaim, encode(claim)) == claim
    assert decode_result(encode_result(claim)) == claim
    with pytest.raises(DomainError):
        repo.run(
            "seller",
            lambda uow: uow.put_claim(
                replace(claim, amount_paisa=1, version=claim.version + 1)
            ),
        )
    with pytest.raises(DomainError):
        repo.run(
            "seller",
            lambda uow: uow.put_claim(replace(claim, status=PaymentStatus.CONFLICT)),
        )


@pytest.mark.parametrize("codes", [(), ("R0",), ("R9",)])
def test_invalid_verification_decision_rejected(codes: tuple[str, ...]) -> None:
    with pytest.raises(DomainError):
        ReconciliationDecision(PaymentStatus.VERIFIED, codes)


def test_evidence_after_dispatch_never_reverses_shipment() -> None:
    service, _, actor, pid = setup()
    service.import_statement_csv(actor, "csv", CSV)
    order = service.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = service.record_claim(actor, "c", order.id, order.version, evidence())
    paid = service.reconcile_claim(actor, "r", claim.id, claim.version)
    approved = service.approve_dispatch(actor, "a", order.id, paid.version)
    shipped = service.dispatch_simulated(actor, "d", order.id, approved.version)
    with pytest.raises(DomainError):
        service.record_claim(
            actor, "new", order.id, shipped.version, evidence(evidence_sha256="b" * 64)
        )
    assert service.get_order(actor, order.id).status == OrderStatus.DISPATCHED
