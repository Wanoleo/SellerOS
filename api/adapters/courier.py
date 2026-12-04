"""Local booking adapter. Network couriers require an outbox outside transactions."""

from datetime import datetime
from hashlib import sha256
from typing import Protocol

from api.domain.models import identifier
from api.domain.reservations import utc


class CourierAdapter(Protocol):
    """Booking is idempotent for the tenant/order pair. Never accepts payment status."""

    def book(
        self, seller_id: str, order_id: str, at: datetime
    ) -> dict[str, str | bool]: ...


class SimulatedCourier:
    """Pure deterministic default, safe to repeat in a database transaction."""

    def book(
        self, seller_id: str, order_id: str, at: datetime
    ) -> dict[str, str | bool]:
        identifier(seller_id)
        identifier(order_id)
        utc(at)
        tracking = sha256(f"courier:{seller_id}:{order_id}".encode()).hexdigest()[:16]
        return {
            "order_id": order_id,
            "courier": "SimulatedCourier",
            "simulated": True,
            "tracking_number": "SIM-" + tracking.upper(),
            "dispatched_at": at.isoformat(),
        }
