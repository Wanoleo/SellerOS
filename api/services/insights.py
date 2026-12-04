"""Bounded deterministic business numbers and record citations for read-only AI tools."""

from datetime import UTC, date, datetime, timedelta, timezone
from typing import TypedDict

from api.domain.backend import BusinessSettings
from api.domain.models import (
    Actor,
    DomainError,
    Order,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    Product,
)
from api.repo.base import UnitOfWork
from api.services.commerce import CommerceService

PKT = timezone(timedelta(hours=5))


class Metrics(TypedDict):
    order_count: int
    pending_payment_count: int
    pending_payment_paisa: int
    held_count: int
    held_value_paisa: int
    fulfilled_revenue_paisa: int
    profit_paisa: int | None
    profit_note: str
    counts_by_status: dict[str, int]
    best_sellers: list[dict[str, str | int]]
    citations: list[str]
    from_utc: str | None
    to_utc: str | None
    unclassified_legacy_orders: int


class InsightService(CommerceService):
    @staticmethod
    def _orders(uow: UnitOfWork) -> list[Order]:
        orders = uow.list_orders(100, None)
        if len(orders) == 100 and uow.list_orders(1, orders[-1].id):
            raise DomainError(
                "report_limit", "Report exceeds 100 orders; use offline reporting", 503
            )
        return orders

    @staticmethod
    def _products(uow: UnitOfWork) -> list[Product]:
        products = uow.list_products(100, None)
        if len(products) == 100 and uow.list_products(1, products[-1].id):
            raise DomainError("report_limit", "Report exceeds 100 products", 503)
        return products

    def metrics(
        self, actor: Actor, day: date | None = None, *, through: date | None = None
    ) -> Metrics:
        if through is not None and (
            day is None or through < day or (through - day).days > 365
        ):
            raise DomainError(
                "invalid_date", "Choose an ordered range of at most 366 days", 422
            )
        try:
            start = (
                datetime.combine(day, datetime.min.time(), PKT).astimezone(UTC)
                if day
                else None
            )
            end = (
                datetime.combine(
                    (through or day) + timedelta(days=1), datetime.min.time(), PKT
                ).astimezone(UTC)
                if day
                else None
            )
        except (ValueError, OverflowError) as exc:
            raise DomainError(
                "invalid_date", "Report date is out of range", 422
            ) from exc

        def read(uow: UnitOfWork) -> Metrics:
            all_orders = self._orders(uow)
            orders = [
                o
                for o in all_orders
                if start is None
                or (
                    o.confirmed_at is not None
                    and end is not None
                    and start <= o.confirmed_at < end
                )
            ]
            pending = [
                o
                for o in orders
                if o.payment_mode == PaymentMode.PREPAID
                and o.payment_status != PaymentStatus.VERIFIED
                and o.status not in {OrderStatus.CANCELLED, OrderStatus.EXPIRED}
            ]
            held = [o for o in orders if o.status == OrderStatus.HELD]
            fulfilled = [
                o
                for o in orders
                if o.status in {OrderStatus.DISPATCHED, OrderStatus.DELIVERED}
            ]
            quantities: dict[str, int] = {}
            sales: dict[str, int] = {}
            costs_known = all(
                item.unit_cost_paisa is not None for o in fulfilled for item in o.items
            )
            gross_profit = sum(
                item.quantity * (item.unit_price_paisa - (item.unit_cost_paisa or 0))
                for o in fulfilled
                for item in o.items
            )
            for order in fulfilled:
                for item in order.items:
                    quantities[item.product_id] = (
                        quantities.get(item.product_id, 0) + item.quantity
                    )
                    sales[item.product_id] = (
                        sales.get(item.product_id, 0)
                        + item.quantity * item.unit_price_paisa
                    )
            result: Metrics = {
                "order_count": len(orders),
                "pending_payment_count": len(pending),
                "pending_payment_paisa": sum(o.total_paisa for o in pending),
                "held_count": len(held),
                "held_value_paisa": sum(o.total_paisa for o in held),
                "fulfilled_revenue_paisa": sum(o.total_paisa for o in fulfilled),
                "profit_paisa": gross_profit if costs_known else None,
                "profit_note": "Gross product margin from immutable order costs; excludes fees, shipping, taxes and refunds."
                if costs_known
                else "Unavailable: historical cost is missing on at least one fulfilled order.",
                "counts_by_status": {
                    status.value: sum(o.status == status for o in orders)
                    for status in OrderStatus
                },
                "best_sellers": [
                    {
                        "product_id": pid,
                        "quantity": quantities[pid],
                        "revenue_paisa": sales[pid],
                    }
                    for pid in sorted(quantities, key=lambda p: (-quantities[p], p))[
                        :10
                    ]
                ],
                "citations": [o.id for o in orders],
                "from_utc": start.isoformat() if start else None,
                "to_utc": end.isoformat() if end else None,
                "unclassified_legacy_orders": sum(
                    o.confirmed_at is None for o in all_orders
                ),
            }
            # Individual orders are bounded, but their sum may exceed the exact
            # integer range of JSON consumers. Fail closed instead of delivering
            # silently rounded financial numbers or crashing the money renderer.
            amounts = [
                result["pending_payment_paisa"],
                result["held_value_paisa"],
                result["fulfilled_revenue_paisa"],
                gross_profit if costs_known else 0,
                *sales.values(),
            ]
            if any(abs(amount) > 9_007_199_254_740_991 for amount in amounts):
                raise DomainError(
                    "report_overflow",
                    "Report totals exceed the supported range; use offline reporting",
                    503,
                )
            return result

        return self._read(actor, read)

    def inventory(self, actor: Actor) -> list[dict[str, str | int | bool]]:
        def read(uow: UnitOfWork) -> list[dict[str, str | int | bool]]:
            products = self._products(uow)
            orders = self._orders(uow)
            settings = uow.get_business_settings() or BusinessSettings()
            now = self.clock.now()
            recent = [
                o
                for o in orders
                if o.status in {OrderStatus.DISPATCHED, OrderStatus.DELIVERED}
                and o.confirmed_at is not None
                and now - timedelta(days=7) <= o.confirmed_at <= now
            ]
            sold: dict[str, int] = {}
            for order in recent:
                for item in order.items:
                    sold[item.product_id] = sold.get(item.product_id, 0) + item.quantity
            return [
                {
                    "product_id": p.id,
                    "available_stock": p.stock - p.reserved,
                    "low_stock": p.stock - p.reserved <= p.low_stock_threshold,
                    "units_sold_7_days": sold.get(p.id, 0),
                    "recommended_quantity": max(
                        0,
                        max(
                            p.low_stock_threshold + 1,
                            (sold.get(p.id, 0) * settings.restock_days + 6) // 7,
                        )
                        - (p.stock - p.reserved),
                    ),
                    "window_days": 7,
                    "target_days": settings.restock_days,
                    "basis": "fulfilled_orders_by_confirmation_date",
                }
                for p in products
                if not p.archived
            ]

        return self._read(actor, read)

    def customer_history(self, actor: Actor, customer_id: str) -> list[Order]:
        # Customer ID comes from the authenticated tool/session binding, never another customer's prompt.
        from api.domain.models import identifier

        identifier(customer_id)

        def read(uow: UnitOfWork) -> list[Order]:
            orders = uow.list_customer_orders(customer_id, 100)
            if len(orders) == 100 and uow.list_customer_orders(
                customer_id, 1, orders[-1].id
            ):
                raise DomainError(
                    "report_limit", "Customer history exceeds the supported page", 503
                )
            return orders

        return self._read(actor, read)
