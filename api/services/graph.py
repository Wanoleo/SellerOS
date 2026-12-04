"""Read-only bounded graph assembly; never makes financial decisions."""

from api.domain.evidence import object_key
from api.domain.graph import (
    MAX_GRAPH_EDGES,
    MAX_GRAPH_NODES,
    MAX_GRAPH_ROOTS,
    GraphEdge,
    GraphNode,
    GraphSnapshot,
    node_id,
)
from api.domain.models import Actor, DomainError, Order
from api.repo.base import UnitOfWork
from api.services.commerce import CommerceService
from api.services.graph_events import (
    record_backfill_action,
    record_backfilled_allocation,
    record_claim_graph,
)
from api.services.statement_csv import reference_digest


class GraphService(CommerceService):
    def backfill_order(
        self, actor: Actor, key: str, oid: str, expected_version: int
    ) -> Order:
        self.require_human()

        def change(uow: UnitOfWork) -> Order:
            order = self._order(uow, oid, expected_version)
            claims = uow.claims_for_order(oid)
            if len(claims) > 10:
                raise DomainError(
                    "graph_limit",
                    "Historical claim scope requires operator review",
                    503,
                )
            related = {
                claim.id: tuple(
                    other
                    for other in uow.claims_for_reference(claim.reference_digest)
                    + uow.claims_for_evidence(claim.evidence_sha256)
                    if other.order_id != oid
                )
                for claim in claims
            }
            allocations = uow.allocations_for_order(oid)
            rows = {
                allocation.id: uow.get_statement_row(allocation.statement_row_id)
                for allocation in allocations
            }
            for allocation in allocations:
                row = rows[allocation.id]
                if (
                    row is None
                    or uow.get_statement_import(row.source_import_id) is None
                ):
                    raise DomainError(
                        "invalid_storage",
                        "Allocation merchant record requires review",
                        503,
                    )
            now = self.clock.now()
            for claim in claims:
                duplicates = tuple(
                    {other.id: other for other in related[claim.id]}.values()
                )
                record_claim_graph(uow, claim, duplicates, now)
            for allocation in allocations:
                row = rows[allocation.id]
                assert row is not None
                record_backfilled_allocation(uow, order, row, allocation, now)
            record_backfill_action(uow, order, self.ids.new_id(), now)
            self._audit(uow, actor, "graph.backfilled", oid)
            return order

        return self._mutate(
            actor,
            key,
            "graph.backfill:" + oid,
            [expected_version],
            change,
            owner_only=True,
        )

    def get_graph(
        self, actor: Actor, *, order_id: str | None = None, txn_id: str | None = None
    ) -> GraphSnapshot:
        if (order_id is None) == (txn_id is None):
            raise DomainError(
                "invalid_graph_root", "Provide exactly one order_id or txn_id", 422
            )

        def read(uow: UnitOfWork) -> GraphSnapshot:
            fingerprint = None
            orders_pending: set[str] = set()
            refs_pending: set[str] = set()
            if order_id is not None:
                self._order(uow, order_id)
                orders_pending.add(order_id)
            else:
                if self.reference_key is None:
                    raise DomainError(
                        "reference_key_required",
                        "Reference matching is not configured",
                        503,
                    )
                assert txn_id is not None
                fingerprint = reference_digest(
                    actor.seller_id, txn_id, self.reference_key
                )
                claims = uow.claims_for_reference(fingerprint)
                orders_pending.update(claim.order_id for claim in claims)
                if (
                    not claims
                    and uow.get_statement_row(fingerprint) is None
                    and not uow.graph_edges_for_reference(fingerprint)
                ):
                    raise DomainError(
                        "not_found", "Transaction reference not found", 404
                    )
                refs_pending.add(fingerprint)
            orders_seen: set[str] = set()
            refs_seen: set[str] = set()
            edges: dict[str, GraphEdge] = {}
            desired_nodes: set[str] = set()
            required_nodes: set[str] = set()
            states: dict[str, dict[str, str | int]] = {}
            backfill = False

            while orders_pending or refs_pending:
                if orders_pending:
                    oid = min(orders_pending)
                    orders_pending.remove(oid)
                    if oid in orders_seen:
                        continue
                    orders_seen.add(oid)
                    if len(orders_seen) > MAX_GRAPH_ROOTS:
                        raise DomainError(
                            "graph_limit", "Graph requires a narrower scope", 503
                        )
                    order = self._order(uow, oid)
                    states[oid] = {
                        "order_status": order.status.value,
                        "payment_status": order.payment_status.value,
                        "total_paisa": order.total_paisa,
                        "evidence_version": order.evidence_version,
                    }
                    incoming = uow.graph_edges_for_order(oid)
                    if not incoming:
                        backfill = True
                    desired_nodes.add(node_id("order", oid))
                else:
                    digest = min(refs_pending)
                    refs_pending.remove(digest)
                    if digest in refs_seen:
                        continue
                    refs_seen.add(digest)
                    if len(refs_seen) > MAX_GRAPH_ROOTS:
                        raise DomainError(
                            "graph_limit", "Graph requires a narrower scope", 503
                        )
                    incoming = uow.graph_edges_for_reference(digest)
                    if uow.get_statement_row(digest) is not None:
                        desired_nodes.add(node_id("statement_row", digest))
                for edge in incoming:
                    edges[edge.id] = edge
                    required_nodes.update((edge.from_id, edge.to_id))
                    for linked_order in (edge.order_id, edge.related_order_id):
                        if linked_order is not None and linked_order not in orders_seen:
                            orders_pending.add(linked_order)
                    if (
                        edge.reference_digest is not None
                        and edge.reference_digest not in refs_seen
                    ):
                        refs_pending.add(edge.reference_digest)
                if len(edges) > MAX_GRAPH_EDGES:
                    raise DomainError("graph_limit", "Graph edge limit exceeded", 503)
            desired_nodes.update(required_nodes)
            if len(desired_nodes) > MAX_GRAPH_NODES:
                raise DomainError("graph_limit", "Graph node limit exceeded", 503)
            nodes: list[GraphNode] = []
            details: dict[str, dict[str, str | int | bool | None]] = {}
            for identity in sorted(desired_nodes):
                node = uow.get_graph_node(identity)
                if node is None:
                    if identity in required_nodes:
                        raise DomainError(
                            "invalid_storage", "Graph endpoint is missing", 503
                        )
                    backfill = True
                    continue
                nodes.append(node)
                details[node.id] = self._details(uow, actor, node)
            explanations = [
                f"Order {oid}: {state['order_status']}; recorded payment status {state['payment_status']}."
                for oid, state in sorted(states.items())
            ]
            if any(node.label == "canonical_backfill" for node in nodes):
                explanations.append(
                    "Canonical links were backfilled; unavailable historical decisions were not reconstructed."
                )
            if any(
                edge.kind == "duplicates" and edge.basis == "reference"
                for edge in edges.values()
            ):
                explanations.append(
                    "Linked claims reported the same transaction-reference fingerprint."
                )
            if any(
                edge.kind == "duplicates" and edge.basis == "sha256"
                for edge in edges.values()
            ):
                explanations.append(
                    "Linked claims reported the same image SHA-256 fingerprint."
                )
            if any(edge.kind == "allocates" for edge in edges.values()):
                explanations.append(
                    "A committed merchant-record allocation was recorded; current order/payment status is shown separately."
                )
            else:
                explanations.append(
                    "No committed allocation is recorded in this graph."
                )
            return {
                "order_id": order_id,
                "reference_fingerprint": fingerprint[:12] if fingerprint else None,
                "nodes": nodes,
                "edges": [edges[key] for key in sorted(edges)],
                "details": details,
                "states": states,
                "explanations": explanations,
                "backfill_required": backfill,
            }

        return self._read(actor, read)

    @staticmethod
    def _details(
        uow: UnitOfWork, actor: Actor, node: GraphNode
    ) -> dict[str, str | int | bool | None]:
        if node.kind == "decision" and node.label == "reconciliation":
            finding = uow.get_investigation(node.ref_id)
            return {
                "available": finding is not None,
                "status": finding.status if finding else None,
                "rules": ",".join(finding.rule_codes) if finding else None,
                "explanation": " ".join(finding.explanations) if finding else None,
            }
        if node.kind == "claim":
            claim = uow.get_claim(node.ref_id)
            return {
                "available": claim is not None,
                "status": claim.status.value if claim else None,
                "amount_paisa": claim.amount_paisa if claim else None,
                "evidence_version": claim.evidence_version if claim else None,
            }
        if node.kind == "receipt":
            receipt = uow.get_evidence(node.ref_id)
            if receipt is not None and receipt.file_ref != object_key(
                actor.seller_id, node.ref_id
            ):
                raise DomainError(
                    "invalid_storage", "Receipt scope requires review", 503
                )
            return {
                "uploaded": receipt is not None,
                "status": receipt.status if receipt else None,
            }
        if node.kind == "statement_row":
            row = uow.get_statement_row(node.ref_id)
            source = uow.get_statement_import(row.source_import_id) if row else None
            return {
                "available": row is not None,
                "amount_paisa": row.amount_paisa if row else None,
                "timestamp": row.ts.isoformat() if row else None,
                "confirmed_source": source is not None and source.status == "confirmed",
            }
        if node.kind == "shipment":
            return {"simulated": node.label == "SimulatedCourier"}
        return {}
