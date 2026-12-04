from dataclasses import replace

from api.domain.models import PaymentMode, PaymentStatus
from api.services.reconciliation import RuleReconciler
from api.tests.test_payments import CSV, evidence, setup


def test_losing_reinvestigation_preserves_a_uniquely_supported_committed_winner() -> (
    None
):
    payments, repo, actor, pid = setup()
    payments.reconciler = RuleReconciler()
    payments.import_statement_csv(actor, "statement", CSV)
    one = payments.confirm_order(actor, "one", "a", [(pid, 1)], PaymentMode.PREPAID)
    two = payments.confirm_order(actor, "two", "b", [(pid, 1)], PaymentMode.PREPAID)
    first = payments.record_claim(
        actor,
        "claim-one",
        one.id,
        one.version,
        replace(evidence(sender_last4="1234"), sender_source="human"),
    )
    second = payments.record_claim(
        actor,
        "claim-two",
        two.id,
        two.version,
        replace(evidence(sender_last4="5678"), sender_source="human"),
    )
    current = repo.run(actor.seller_id, lambda uow: uow.get_claim(first.id))
    assert current is not None
    winner = payments.reconcile_claim(actor, "winner", current.id, current.version)
    assert winner.payment_status == PaymentStatus.VERIFIED
    loser = payments.reconcile_claim(actor, "loser", second.id, second.version)
    assert loser.payment_status == PaymentStatus.CONFLICT
    assert payments.get_order(actor, one.id) == winner
    with repo.transaction(actor.seller_id) as data:
        assert len(data.allocations) == 1 and not data.approvals and not data.shipments

    # New competing evidence invalidates the old winner; preservation is not a bypass.
    three = payments.confirm_order(actor, "three", "c", [(pid, 1)], PaymentMode.PREPAID)
    payments.record_claim(
        actor,
        "claim-three",
        three.id,
        three.version,
        replace(evidence(sender_last4="1234"), sender_source="human"),
    )
    updated = repo.run(actor.seller_id, lambda uow: uow.get_claim(second.id))
    assert updated is not None
    payments.reconcile_claim(actor, "loser-again", updated.id, updated.version)
    assert payments.get_order(actor, one.id).payment_status != PaymentStatus.VERIFIED
