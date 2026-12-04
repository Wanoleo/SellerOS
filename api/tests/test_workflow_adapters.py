from datetime import UTC, datetime

import pytest

from api.adapters.channel import SimulatedDelivery
from api.adapters.courier import SimulatedCourier
from api.domain.models import DomainError, OrderStatus, PaymentMode
from api.services.operations import OperationsService
from api.tests.test_payments import setup


def test_default_courier_is_deterministic_tenant_bound_and_local() -> None:
    adapter = SimulatedCourier()
    now = datetime(2026, 12, 4, tzinfo=UTC)
    one = adapter.book("seller", "order", now)
    assert one == adapter.book("seller", "order", now)
    assert (
        one["tracking_number"] != adapter.book("other", "order", now)["tracking_number"]
    )
    assert one["simulated"] is True and one["dispatched_at"] == now.isoformat()
    receipt = SimulatedDelivery().send_approved("seller", "draft", now)
    assert receipt.simulated and receipt.sent_at == now


def test_fulfillment_records_timestamps_without_bypassing_approval() -> None:
    service, repo, actor, pid = setup()
    order = service.confirm_order(
        actor, "order", "customer", [(pid, 1)], PaymentMode.COD
    )
    with pytest.raises(DomainError):
        service.dispatch_simulated(actor, "too-soon", order.id, order.version)
    approved = service.approve_dispatch(actor, "approve", order.id, order.version)
    dispatched = service.dispatch_simulated(
        actor, "dispatch", order.id, approved.version
    )
    assert dispatched.status == OrderStatus.DISPATCHED
    operations = OperationsService(repo, clock=service.clock, demo_enabled=True)
    booked = operations.get_shipment(actor, order.id)
    assert (
        booked["approved_at"] and booked["dispatched_at"] and booked["tracking_number"]
    )
    assert "delivered_at" not in booked
    delivered = operations.mark_delivered(
        actor, "delivery", order.id, dispatched.version
    )
    assert delivered.status == OrderStatus.DELIVERED
    final = operations.get_shipment(actor, order.id)
    assert final["delivered_at"] and final["dispatched_at"] == booked["dispatched_at"]
    assert (
        service.dispatch_simulated(actor, "dispatch", order.id, approved.version)
        == dispatched
    )
