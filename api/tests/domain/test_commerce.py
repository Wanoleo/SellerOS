import unittest
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from enum import Enum
from typing import cast

from api.domain.models import (
    Actor,
    Allocation,
    DomainError,
    Order,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    Role,
)
from api.domain.state import (
    ORDER_TRANSITIONS,
    PAYMENT_TRANSITIONS,
    allocation_invariant,
    check_order_transition,
    check_payment_transition,
)
from api.repo.memory import MemoryRepository
from api.services.commerce import CommerceService


class CommerceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.repo = MemoryRepository()
        self.repo.seed_member("seller-a", "owner", Role.OWNER)
        self.repo.seed_member("seller-a", "staff", Role.STAFF)
        self.repo.seed_member("seller-b", "other", Role.OWNER)
        self.owner = Actor("owner", "seller-a", Role.OWNER)
        self.staff = Actor("staff", "seller-a", Role.STAFF)
        self.other = Actor("other", "seller-b", Role.OWNER)
        self.service = CommerceService(self.repo, demo_enabled=True)
        self.product = self.service.create_product(
            self.owner, "p1", "Box", 500000, 470000, 2
        )

    def order(
        self, key: str = "order", mode: PaymentMode = PaymentMode.PREPAID
    ) -> Order:
        return self.service.confirm_order(
            self.owner, key, "customer", [(self.product.id, 1)], mode
        )

    def mark_verified(self, order_id: str) -> None:
        # Test fixture simulates the future deterministic Trust Layer transaction.
        with self.repo.transaction("seller-a") as data:
            order = data.orders[order_id]
            data.statement_amounts["row"] = order.total_paisa
            data.allocations["a"] = Allocation("a", "row", order_id, order.total_paisa)
            data.orders[order_id] = replace(
                order,
                payment_status=PaymentStatus.VERIFIED,
                status=OrderStatus.READY_FOR_APPROVAL,
            )

    def test_transition_tables_exhaustive(self) -> None:
        def verify[S: Enum](
            states: type[S], table: dict[S, frozenset[S]], check: Callable[[S, S], None]
        ) -> None:
            for before in states:
                for after in states:
                    if after in table[before]:
                        check(before, after)
                    else:
                        with self.assertRaises(DomainError):
                            check(before, after)

        verify(OrderStatus, ORDER_TRANSITIONS, check_order_transition)
        verify(PaymentStatus, PAYMENT_TRANSITIONS, check_payment_transition)

    def test_prices_from_catalog_and_stock_reserved_atomically(self) -> None:
        order = self.order()
        self.assertEqual(order.total_paisa, 500000)
        self.assertEqual(order.payment_status, PaymentStatus.AWAITING)
        with self.repo.transaction("seller-a") as data:
            self.assertEqual(data.products[self.product.id].reserved, 1)
            self.assertTrue(any(a.action == "order.confirmed" for a in data.audit))

    def test_replay_and_conflicting_payload(self) -> None:
        first = self.order()
        self.assertEqual(first, self.order())
        with self.assertRaises(DomainError) as caught:
            self.service.confirm_order(
                self.owner,
                "order",
                "different",
                [(self.product.id, 1)],
                PaymentMode.PREPAID,
            )
        self.assertEqual(caught.exception.code, "idempotency_conflict")
        with self.repo.transaction("seller-a") as data:
            self.assertEqual(data.products[self.product.id].reserved, 1)

    def test_tenant_and_role_cannot_be_forged(self) -> None:
        with self.assertRaises(DomainError):
            self.service.get_order(self.other, self.order().id)
        forged = Actor("staff", "seller-a", Role.OWNER)
        with self.assertRaises(DomainError):
            self.service.create_product(forged, "fake", "Box", 1, 1, 1)

    def test_dispatch_denied_without_payment_and_audit_unchanged(self) -> None:
        order = self.order()
        with self.repo.transaction("seller-a") as data:
            count = len(data.audit)
        with self.assertRaises(DomainError):
            self.service.approve_dispatch(
                self.owner, "approve", order.id, order.version
            )
        with self.repo.transaction("seller-a") as data:
            self.assertEqual(len(data.audit), count)
            self.assertFalse(data.approvals)

    def test_verified_requires_committed_allocation(self) -> None:
        order = self.order()
        with self.repo.transaction("seller-a") as data:
            data.orders[order.id] = replace(
                order,
                payment_status=PaymentStatus.VERIFIED,
                status=OrderStatus.READY_FOR_APPROVAL,
            )
        with self.assertRaises(DomainError):
            self.service.approve_dispatch(self.owner, "approve", order.id, 1)

    def test_approval_dispatch_and_replay_consume_stock_once(self) -> None:
        order = self.order()
        self.mark_verified(order.id)
        approved = self.service.approve_dispatch(self.staff, "approve", order.id, 1)
        dispatched = self.service.dispatch_simulated(
            self.owner, "dispatch", order.id, approved.version
        )
        self.assertEqual(dispatched.status, OrderStatus.DISPATCHED)
        self.assertEqual(
            dispatched,
            self.service.dispatch_simulated(
                self.owner, "dispatch", order.id, approved.version
            ),
        )
        with self.repo.transaction("seller-a") as data:
            self.assertEqual(data.products[self.product.id].stock, 1)
            self.assertEqual(data.products[self.product.id].reserved, 0)
            self.assertEqual(len(data.shipments), 1)
            self.assertTrue(next(iter(data.shipments.values()))["simulated"])

    def test_cod_still_requires_human_approval(self) -> None:
        order = self.order(mode=PaymentMode.COD)
        with self.assertRaises(DomainError):
            self.service.dispatch_simulated(self.owner, "d", order.id, 1)
        approved = self.service.approve_dispatch(self.owner, "a", order.id, 1)
        self.service.dispatch_simulated(self.owner, "d", order.id, approved.version)

    def test_stale_version_and_new_evidence_invalidate_approval(self) -> None:
        order = self.order()
        self.mark_verified(order.id)
        with self.assertRaises(DomainError):
            self.service.approve_dispatch(self.owner, "a", order.id, 99)
        approved = self.service.approve_dispatch(self.owner, "a", order.id, 1)
        held = self.service.invalidate_evidence(
            self.owner, "new", order.id, approved.version
        )
        self.assertEqual(held.status, OrderStatus.HELD)
        self.assertEqual(held.payment_status, PaymentStatus.CLAIMED)
        with self.assertRaises(DomainError):
            self.service.dispatch_simulated(self.owner, "d", order.id, held.version)

    def test_cancellation_releases_reservation_once(self) -> None:
        order = self.order()
        cancelled = self.service.cancel_order(self.owner, "cancel", order.id, 1)
        self.assertEqual(
            cancelled, self.service.cancel_order(self.owner, "cancel", order.id, 1)
        )
        with self.repo.transaction("seller-a") as data:
            self.assertEqual(data.products[self.product.id].reserved, 0)
            self.assertEqual(data.products[self.product.id].stock, 2)

    def test_last_stock_concurrency(self) -> None:
        def attempt(index: int) -> bool:
            try:
                self.order(str(index))
                return True
            except DomainError as exc:
                self.assertEqual(exc.code, "insufficient_stock")
                return False

        with ThreadPoolExecutor(max_workers=12) as pool:
            results = list(pool.map(attempt, range(30)))
        self.assertEqual(sum(results), 2)

    def test_concurrent_replay_creates_one_order_and_one_reservation(self) -> None:
        with ThreadPoolExecutor(max_workers=12) as pool:
            orders = list(pool.map(lambda _: self.order(), range(30)))
        self.assertEqual(len({o.id for o in orders}), 1)
        with self.repo.transaction("seller-a") as data:
            self.assertEqual(len(data.orders), 1)
            self.assertEqual(data.products[self.product.id].reserved, 1)

    def test_simulator_disabled_by_default(self) -> None:
        service = CommerceService(self.repo)
        order = self.order(mode=PaymentMode.COD)
        approved = service.approve_dispatch(self.owner, "a", order.id, 1)
        with self.assertRaises(DomainError) as caught:
            service.dispatch_simulated(self.owner, "d", order.id, approved.version)
        self.assertEqual(caught.exception.code, "simulation_disabled")

    def test_path_injection_is_rejected(self) -> None:
        for sid in ("", "../seller-b", "seller-a/products", "seller.a", "x" * 129):
            with self.assertRaises(DomainError), self.repo.transaction(sid):
                pass

    def test_duplicate_lines_rollback(self) -> None:
        with self.assertRaises(DomainError):
            self.service.confirm_order(
                self.owner,
                "bad",
                "customer",
                [(self.product.id, 1), (self.product.id, 1)],
                PaymentMode.PREPAID,
            )
        with self.repo.transaction("seller-a") as data:
            self.assertEqual(data.products[self.product.id].reserved, 0)

    def test_multi_item_total_and_price_floor(self) -> None:
        second = self.service.create_product(
            self.owner, "second", "Small box", 12345, 12300, 5
        )
        order = self.service.confirm_order(
            self.owner,
            "multi",
            "customer",
            [(self.product.id, 1), (second.id, 3)],
            PaymentMode.PREPAID,
        )
        self.assertEqual(order.total_paisa, 537035)
        with self.assertRaises(DomainError):
            self.service.create_product(self.owner, "bad-floor", "Box", 100, 101, 1)

    def test_failed_multi_item_reservation_rolls_back(self) -> None:
        with self.assertRaises(DomainError):
            self.service.confirm_order(
                self.owner,
                "bad",
                "customer",
                [(self.product.id, 1), ("missing", 1)],
                PaymentMode.PREPAID,
            )
        with self.repo.transaction("seller-a") as data:
            self.assertEqual(data.products[self.product.id].reserved, 0)
            self.assertFalse(data.orders)

    def test_float_bool_negative_money_rejected(self) -> None:
        for price in (True, 1.5, -1):
            with self.assertRaises(DomainError):
                self.service.create_product(
                    self.owner, "bad", "Box", cast(int, price), 0, 1
                )

    def test_allocation_overuse_fails_guard(self) -> None:
        order = self.order()
        self.mark_verified(order.id)
        with self.repo.transaction("seller-a") as data:
            data.allocations["extra"] = Allocation("extra", "row", order.id, 1)
            self.assertFalse(allocation_invariant(data))
        with self.assertRaises(DomainError):
            self.service.approve_dispatch(self.owner, "a", order.id, 1)

    def test_audit_and_snapshot_cannot_be_modified_after_commit(self) -> None:
        with self.repo.transaction("seller-a") as escaped:
            pass
        escaped.products.clear()
        with self.repo.transaction("seller-a") as data:
            self.assertTrue(data.products)
        with self.assertRaises(DomainError), self.repo.transaction("seller-a") as data:
            data.audit = ()


if __name__ == "__main__":
    unittest.main()
