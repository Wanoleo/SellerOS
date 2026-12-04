from dataclasses import replace
from datetime import timedelta

import pytest

from api.domain.models import DomainError, PaymentMode, PaymentStatus
from api.services.reconciliation import RuleReconciler
from api.tests.test_payments import CSV, evidence, setup


@pytest.mark.parametrize(
    "case,status,rule",
    [
        ("match", PaymentStatus.VERIFIED, "R1"),
        ("amount", PaymentStatus.CONFLICT, "R2"),
        ("missing", PaymentStatus.UNVERIFIED, "R3"),
        ("sender", PaymentStatus.CONFLICT, "R7"),
        ("late", PaymentStatus.UNVERIFIED, "R6"),
        ("advisory", PaymentStatus.UNVERIFIED, "R6"),
    ],
)
def test_real_rules_and_persisted_facts(
    case: str, status: PaymentStatus, rule: str
) -> None:
    payments, repo, owner, pid = setup()
    payments.reconciler = RuleReconciler()
    if case != "missing":
        payments.import_statement_csv(owner, "csv", CSV)
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    data = evidence()
    if case == "amount":
        data = replace(data, amount_paisa=499999)
    elif case == "sender":
        data = replace(data, sender_last4="9999")
    elif case == "late":
        data = replace(data, ts=data.ts + timedelta(days=2))
    elif case == "advisory":
        data = replace(data, advisory_hold=True)
    claim = payments.record_claim(owner, "c", order.id, order.version, data)
    result = payments.reconcile_claim(owner, "r", claim.id, claim.version)
    assert result.payment_status == status
    with repo.transaction("seller") as state:
        finding = next(iter(state.investigations.values()))
        assert rule in finding.rule_codes
        assert finding.status == status.value
        assert bool(state.drafts) == (status != PaymentStatus.VERIFIED)
        assert all(
            d.status == "pending" and d.sent_at is None for d in state.drafts.values()
        )


def test_real_rules_unique_sender_resolution_and_loser_remains_held() -> None:
    payments, repo, owner, pid = setup()
    payments.reconciler = RuleReconciler()
    payments.import_statement_csv(owner, "csv", CSV)
    orders = [
        payments.confirm_order(
            owner, f"o{i}", f"customer-{i}", [(pid, 1)], PaymentMode.PREPAID
        )
        for i in range(2)
    ]
    claims = [
        payments.record_claim(
            owner,
            f"c{i}",
            o.id,
            o.version,
            evidence(sender_last4=None, evidence_id=f"receipt-{i}"),
        )
        for i, o in enumerate(orders)
    ]
    for i, claim in enumerate(claims):
        with repo.transaction("seller") as state:
            stored = state.payment_claims.get(claim.id)
        assert stored is not None
        assert (
            payments.reconcile_claim(
                owner, f"r{i}", stored.id, stored.version
            ).payment_status
            == PaymentStatus.CONFLICT
        )
    second = payments.get_order(owner, orders[1].id)
    new = payments.record_claim(
        owner, "new", second.id, second.version, evidence(sender_last4="1234")
    )
    assert (
        payments.reconcile_claim(owner, "resolve", new.id, new.version).payment_status
        == PaymentStatus.VERIFIED
    )
    assert (
        payments.get_order(owner, orders[0].id).payment_status == PaymentStatus.CONFLICT
    )


def test_public_claim_requires_persisted_ready_evidence() -> None:
    payments, _, owner, pid = setup()
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    with pytest.raises(DomainError) as invalid:
        payments.record_claim(
            owner,
            "c",
            order.id,
            order.version,
            evidence(),
            require_stored_evidence=True,
        )
    assert invalid.value.code == "invalid_evidence"
