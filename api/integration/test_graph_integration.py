import pytest

from api.domain.models import Actor, DomainError, PaymentMode, Role
from api.integration.test_payment_ledger_integration import KEY, environment, receipt
from api.services.graph import GraphService


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_graph_committed_allocation_repository_parity(storage: str) -> None:
    payments, repo, actor, pid = environment(storage)
    order = payments.confirm_order(
        actor, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(actor, "c", order.id, order.version, receipt())
    paid = payments.reconcile_claim(actor, "r", claim.id, claim.version)
    approved = payments.approve_dispatch(actor, "approve", order.id, paid.version)
    payments.dispatch_simulated(actor, "dispatch", order.id, approved.version)
    graph = GraphService(repo, reference_key=KEY)
    view = graph.get_graph(actor, order_id=order.id)
    assert view["states"][order.id]["order_status"] == "DISPATCHED"
    assert {edge.kind for edge in view["edges"]} >= {"allocates", "matches", "ships"}
    assert any(data.get("simulated") is True for data in view["details"].values())
    assert not view["backfill_required"]
    assert graph.get_graph(actor, txn_id="TXN-A1")["edges"] == view["edges"]
    assert graph.get_graph(actor, order_id=order.id) == view
    with pytest.raises(DomainError):
        graph.get_graph(
            Actor(actor.uid, "other-" + actor.seller_id, Role.OWNER), order_id=order.id
        )


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_graph_duplicate_connections_repository_parity(storage: str) -> None:
    payments, repo, actor, pid = environment(storage)
    orders = [
        payments.confirm_order(
            actor, f"o{i}", f"customer-{i}", [(pid, 1)], PaymentMode.PREPAID
        )
        for i in range(2)
    ]
    for i, order in enumerate(orders):
        payments.record_claim(actor, f"c{i}", order.id, order.version, receipt())
    graph = GraphService(repo, reference_key=KEY)
    view = graph.get_graph(actor, order_id=orders[1].id)
    assert set(view["states"]) == {order.id for order in orders}
    assert {edge.basis for edge in view["edges"] if edge.kind == "duplicates"} == {
        "sha256",
        "reference",
    }
    assert not any(edge.kind == "allocates" for edge in view["edges"])
