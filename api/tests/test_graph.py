from dataclasses import replace
from unittest.mock import patch

import pytest

from api.domain.models import Actor, DomainError, PaymentMode, PaymentStatus, Role
from api.repo.codec import decode, encode
from api.repo.memory import MemoryUnitOfWork
from api.services.graph import GraphService
from api.tests.test_payments import CSV, KEY, evidence, setup


def test_legacy_graph_backfill_reconstructs_only_canonical_facts() -> None:
    payments, repo, owner, pid = setup()
    order = payments.confirm_order(
        owner, "legacy", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    payments.record_claim(owner, "claim", order.id, order.version, evidence())
    order = payments.get_order(owner, order.id)
    with repo.transaction("seller") as data:
        data.graph_nodes.clear()
        data.graph_edges.clear()
    graph = GraphService(repo, reference_key=KEY)
    assert graph.get_graph(owner, order_id=order.id)["backfill_required"]
    graph.backfill_order(owner, "backfill", order.id, order.version)
    snapshot = graph.get_graph(owner, order_id=order.id)
    assert not snapshot["backfill_required"]
    assert not any(
        edge.kind in {"matches", "allocates", "decided_by"}
        for edge in snapshot["edges"]
    )
    graph.backfill_order(owner, "backfill", order.id, order.version)
    assert graph.get_graph(owner, order_id=order.id) == snapshot


def test_verified_graph_contains_committed_merchant_match_and_allocation() -> None:
    payments, repo, owner, pid = setup()
    payments.import_statement_csv(owner, "csv", CSV)
    order = payments.confirm_order(
        owner, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(owner, "claim", order.id, order.version, evidence())
    payments.reconcile_claim(owner, "reconcile", claim.id, claim.version)
    graph = GraphService(repo, reference_key=KEY)
    view = graph.get_graph(owner, order_id=order.id)
    assert not view["backfill_required"]
    assert {edge.kind for edge in view["edges"]} >= {
        "placed",
        "reserves",
        "claims_payment",
        "matches",
        "allocates",
        "decided_by",
    }
    nodes = {node.id: node for node in view["nodes"]}
    assert all(edge.from_id in nodes and edge.to_id in nodes for edge in view["edges"])
    assert any(
        node.kind == "statement_row" and node.source == "merchant"
        for node in nodes.values()
    )
    assert view["states"][order.id]["payment_status"] == "VERIFIED"
    by_reference = graph.get_graph(owner, txn_id="TXN-A1")
    assert {edge.id for edge in by_reference["edges"]} == {
        edge.id for edge in view["edges"]
    }


def test_duplicate_graph_has_reference_and_image_facts_but_no_allocation() -> None:
    payments, repo, owner, pid = setup()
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
            order.id,
            order.version,
            evidence(evidence_id=f"receipt-{i}"),
        )
        for i, order in enumerate(orders)
    ]
    payments.reconcile_claim(owner, "reconcile", claims[-1].id, claims[-1].version)
    view = GraphService(repo, reference_key=KEY).get_graph(owner, order_id=orders[0].id)
    assert {edge.basis for edge in view["edges"] if edge.kind == "duplicates"} == {
        "reference",
        "sha256",
    }
    assert not any(edge.kind == "allocates" for edge in view["edges"])
    assert set(view["states"]) == {order.id for order in orders}
    assert all(
        state["payment_status"] == "CONFLICT" for state in view["states"].values()
    )


def test_missing_merchant_record_never_gets_a_matching_edge() -> None:
    payments, repo, owner, pid = setup()
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(owner, "c", order.id, order.version, evidence())
    held = payments.reconcile_claim(owner, "r", claim.id, claim.version)
    assert held.payment_status == PaymentStatus.UNVERIFIED
    view = GraphService(repo, reference_key=KEY).get_graph(owner, order_id=order.id)
    assert not any(edge.kind in {"matches", "allocates"} for edge in view["edges"])


def test_graph_is_read_only_and_replays_do_not_duplicate_events() -> None:
    payments, repo, owner, pid = setup()
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    assert (
        payments.confirm_order(owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID)
        == order
    )
    with repo.transaction("seller") as data:
        before = (dict(data.graph_nodes), dict(data.graph_edges), data.audit)
    graph = GraphService(repo, reference_key=KEY)
    assert graph.get_graph(owner, order_id=order.id) == graph.get_graph(
        owner, order_id=order.id
    )
    with repo.transaction("seller") as data:
        assert (data.graph_nodes, data.graph_edges, data.audit) == before


def test_graph_requires_one_scoped_root_and_existing_parent() -> None:
    payments, repo, owner, pid = setup()
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    graph = GraphService(repo, reference_key=KEY)
    for kwargs in ({}, {"order_id": order.id, "txn_id": "TXN-A1"}):
        with pytest.raises(DomainError) as invalid:
            graph.get_graph(owner, **kwargs)
        assert invalid.value.status == 422
    with pytest.raises(DomainError) as denied:
        graph.get_graph(Actor("owner", "other", Role.OWNER), order_id=order.id)
    assert denied.value.status == 404
    with pytest.raises(DomainError):
        graph.get_graph(owner, order_id="missing")


def test_graph_history_remains_but_current_status_changes_after_new_evidence() -> None:
    payments, repo, owner, pid = setup()
    payments.import_statement_csv(owner, "csv", CSV)
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(owner, "c", order.id, order.version, evidence())
    paid = payments.reconcile_claim(owner, "r", claim.id, claim.version)
    payments.invalidate_evidence(owner, "new-evidence", order.id, paid.version)
    view = GraphService(repo, reference_key=KEY).get_graph(owner, order_id=order.id)
    assert view["states"][order.id]["payment_status"] == "CLAIMED"
    assert any(edge.kind == "allocates" for edge in view["edges"])


def test_graph_nodes_are_immutable_and_missing_history_is_explicit() -> None:
    payments, repo, owner, pid = setup()
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    with repo.transaction("seller") as data:
        node = next(iter(data.graph_nodes.values()))
    with pytest.raises(DomainError):
        repo.run(
            "seller", lambda uow: uow.put_graph_node(replace(node, label="tampered"))
        )
    with repo.transaction("seller") as data:
        data.graph_nodes.clear()
        data.graph_edges.clear()
    view = GraphService(repo, reference_key=KEY).get_graph(owner, order_id=order.id)
    assert view["backfill_required"] and view["nodes"] == []


def test_graph_failure_rolls_back_order_stock_audit_and_replay() -> None:
    payments, repo, owner, pid = setup()
    with repo.transaction("seller") as data:
        before = (
            dict(data.products),
            dict(data.orders),
            data.audit,
            dict(data.graph_nodes),
            dict(data.graph_edges),
        )
    with (
        patch.object(
            MemoryUnitOfWork,
            "put_graph_edge",
            side_effect=DomainError("invalid_graph", "Synthetic failure", 503),
        ),
        pytest.raises(DomainError),
    ):
        payments.confirm_order(owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID)
    with repo.transaction("seller") as data:
        assert (
            data.products,
            data.orders,
            data.audit,
            data.graph_nodes,
            data.graph_edges,
        ) == before
    # Same request succeeds after failure: no replay entry escaped the rollback.
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    assert GraphService(repo).get_graph(owner, order_id=order.id)["nodes"]


def test_graph_records_round_trip_through_strict_document_codec() -> None:
    payments, repo, owner, pid = setup()
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    view = GraphService(repo).get_graph(owner, order_id=order.id)
    for node in view["nodes"]:
        assert decode(type(node), encode(node)) == node
    for edge in view["edges"]:
        assert decode(type(edge), encode(edge)) == edge


def test_graph_connected_order_limit_fails_without_truncating_facts() -> None:
    payments, repo, owner, _ = setup()
    product = payments.create_product(owner, "large", "Box", 500000, 470000, 10)
    orders = [
        payments.confirm_order(
            owner, f"o{i}", f"customer-{i}", [(product.id, 1)], PaymentMode.PREPAID
        )
        for i in range(6)
    ]
    for i, order in enumerate(orders):
        payments.record_claim(owner, f"c{i}", order.id, order.version, evidence())
    with pytest.raises(DomainError) as oversized:
        GraphService(repo, reference_key=KEY).get_graph(owner, order_id=orders[0].id)
    assert oversized.value.code == "graph_limit"
