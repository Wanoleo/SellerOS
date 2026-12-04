from dataclasses import dataclass
from datetime import datetime, timedelta

from api.domain.models import (
    DomainError,
    Order,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    integer,
)


def utc(value: datetime) -> None:
    if not isinstance(value, datetime) or value.utcoffset() != timedelta(0):
        raise DomainError("invalid_time", "UTC timestamp required", 422)


@dataclass(frozen=True)
class ReservationSettings:
    reservation_ttl_seconds: int | None = None
    version: int = 1
    id: str = "reservation"

    def __post_init__(self) -> None:
        integer(self.version, minimum=1)
        if self.id != "reservation":
            raise DomainError("invalid_settings", "Invalid reservation settings", 422)
        if self.reservation_ttl_seconds is not None:
            integer(self.reservation_ttl_seconds, minimum=60)
            if self.reservation_ttl_seconds > 604800:
                raise DomainError(
                    "invalid_settings",
                    "Reservation TTL must be at most seven days",
                    422,
                )


def expiry_eligible(order: Order) -> bool:
    # Claims/disputes require human review rather than automatic stock release.
    return (
        order.payment_mode == PaymentMode.PREPAID
        and order.payment_status == PaymentStatus.AWAITING
        and order.evidence_version == 0
        and order.status in {OrderStatus.DRAFT, OrderStatus.CONFIRMED, OrderStatus.HELD}
    )
