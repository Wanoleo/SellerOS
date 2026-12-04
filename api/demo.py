"""Backend golden driver: synthetic field fixtures, real domain rules, no AI calls."""

from hashlib import sha256
from io import BytesIO

from PIL import Image

from api.domain.models import (
    Actor,
    DomainError,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    Role,
)
from api.domain.payments import ClaimInput
from api.repo.memory import MemoryRepository
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.evidence import EvidenceService
from api.services.graph import GraphService
from api.services.jobs import JobService
from api.services.messages import MessageService
from api.services.operations import OperationsService
from api.services.payments import PaymentService
from api.services.reconciliation import RuleReconciler
from api.services.statement_csv import parse_time

FIXTURE_KEY = b"selleros-synthetic-fixture-reference-key-only"
TIME = parse_time("2026-12-01T07:00:00Z")


def synthetic_receipt(label: str) -> bytes:
    # Reproducible noise ensures unrelated synthetic receipts have distinct hashes.
    raw = b"".join(sha256(f"{label}:{i}".encode()).digest() for i in range(96))
    image = Image.frombytes("RGB", (32, 32), raw)
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def golden() -> dict[str, int | str | bool]:
    repo = MemoryRepository()
    repo.seed_member("synthetic-demo", "owner", Role.OWNER)
    actor = Actor("owner", "synthetic-demo", Role.OWNER)
    jobs = JobService(repo)
    payments = PaymentService(
        repo, demo_enabled=True, reference_key=FIXTURE_KEY, reconciler=RuleReconciler()
    )
    messages = MessageService(repo, jobs, demo_enabled=True)
    ops = OperationsService(repo, demo_enabled=True, reference_key=FIXTURE_KEY)
    images = EvidenceService(repo, MemoryEvidenceStorage())
    product = payments.create_product(
        actor, "product", "Chocolate Box", 500000, 470000, 10, unit_cost_paisa=350000
    )
    payments.import_statement_csv(
        actor,
        "csv",
        "txn_id,amount,timestamp,sender_last4\n"
        "TXN-A1,5000,2026-12-01T07:00:00Z,1234\nTXN-B7,5000,2026-12-01T07:00:00Z,5678\n",
    )
    orders = []
    claims = []
    for index, customer in enumerate(("ali", "sara", "bilal")):
        messages.open_simulated_conversation(
            actor, "conversation-" + customer, customer, customer
        )
        messages.ingest_text(
            actor,
            "chat-" + customer,
            customer,
            "confirm",
            "I confirm one Chocolate Box, prepaid.",
        )
        order = payments.confirm_order(
            actor,
            "order-" + customer,
            customer,
            [(product.id, 1)],
            PaymentMode.PREPAID,
            conversation_id=customer,
        )
        receipt = images.upload(
            actor,
            "image-" + customer,
            synthetic_receipt("A1" if index < 2 else "B7"),
            "image/png",
        )
        data = ClaimInput(
            "TXN-A1" if index < 2 else "TXN-B7",
            500000,
            TIME,
            receipt.id,
            receipt.sha256,
            None if index < 2 else "5678",
        )
        claim = payments.record_claim(
            actor,
            "claim-" + customer,
            order.id,
            order.version,
            data,
            require_stored_evidence=True,
        )
        orders.append(order)
        claims.append(claim)
    results = []
    for index, claim in enumerate(claims):
        current = repo.run(actor.seller_id, lambda uow: uow.get_claim(claim.id))  # noqa: B023 -- callback executes synchronously
        assert current is not None
        results.append(
            payments.reconcile_claim(
                actor, f"investigate-{index}", current.id, current.version
            )
        )
    assert [o.payment_status for o in results] == [
        PaymentStatus.CONFLICT,
        PaymentStatus.CONFLICT,
        PaymentStatus.VERIFIED,
    ]
    drafts = ops.list_drafts(actor)
    assert len(drafts) == 2 and all(d.status == "pending" for d in drafts)
    try:
        payments.dispatch_simulated(
            actor, "forbidden", results[0].id, results[0].version
        )
    except DomainError as exc:
        assert exc.code == "dispatch_blocked"
    else:
        raise AssertionError("Unverified dispatch was accepted")
    sara = payments.get_order(actor, orders[1].id)
    old = claims[1]
    new = payments.record_claim(
        actor,
        "curveball",
        sara.id,
        sara.version,
        ClaimInput(
            "TXN-A1",
            500000,
            TIME,
            old.evidence_id,
            old.evidence_sha256,
            "1234",
            sender_source="human",
        ),
        require_stored_evidence=True,
    )
    paid = payments.reconcile_claim(actor, "resolve", new.id, new.version)
    assert paid.payment_status == PaymentStatus.VERIFIED
    assert payments.reconcile_claim(actor, "resolve", new.id, new.version) == paid
    assert (
        payments.get_order(actor, orders[0].id).payment_status == PaymentStatus.CONFLICT
    )
    for index, order in enumerate((paid, results[2])):
        approved = payments.approve_dispatch(
            actor, f"approve-{index}", order.id, order.version
        )
        dispatched = payments.dispatch_simulated(
            actor, f"dispatch-{index}", order.id, approved.version
        )
        assert dispatched.status == OrderStatus.DISPATCHED
        assert ops.get_shipment(actor, order.id)["simulated"] is True
    graph = GraphService(repo, reference_key=FIXTURE_KEY).get_graph(
        actor, order_id=orders[0].id
    )
    assert {edge.kind for edge in graph["edges"]} >= {
        "duplicates",
        "matches",
        "allocates",
    }
    with repo.transaction(actor.seller_id) as state:
        assert len(state.allocations) == 2
        assert all(
            sum(
                a.amount_paisa
                for a in state.allocations.values()
                if a.statement_row_id == row.id
            )
            <= row.amount_paisa
            for row in state.statement_rows.values()
        )
        assert (
            state.products[product.id].stock == 8
            and state.products[product.id].reserved == 1
        )
    return {
        "synthetic": True,
        "mode": "backend_fixture_driver",
        "orders": 3,
        "verified": 2,
        "held": 1,
        "allocations": 2,
        "simulated_shipments": 2,
        "note": "AI extraction and frontend are not exercised by this driver.",
    }


if __name__ == "__main__":
    import json

    print(json.dumps(golden()))
