from hypothesis import given, settings
from hypothesis import strategies as st

from api.domain.models import Actor, DomainError, PaymentMode, Role
from api.repo.memory import MemoryRepository
from api.services.commerce import CommerceService


@settings(max_examples=40, deadline=None)
@given(
    stock=st.integers(min_value=0, max_value=20),
    quantities=st.lists(st.integers(min_value=1, max_value=5), max_size=25),
)
def test_random_orders_conserve_available_stock(
    stock: int, quantities: list[int]
) -> None:
    repo = MemoryRepository()
    repo.seed_member("seller", "owner", Role.OWNER)
    actor = Actor("owner", "seller", Role.OWNER)
    service = CommerceService(repo)
    product = service.create_product(
        actor, "product", "Synthetic box", 12345, 12000, stock
    )
    used, accepted = 0, 0
    for index, quantity in enumerate(quantities):
        if used + quantity <= stock:
            order = service.confirm_order(
                actor,
                f"order-{index}",
                "customer",
                [(product.id, quantity)],
                PaymentMode.PREPAID,
            )
            assert order.total_paisa == quantity * 12345
            assert (
                service.confirm_order(
                    actor,
                    f"order-{index}",
                    "customer",
                    [(product.id, quantity)],
                    PaymentMode.PREPAID,
                )
                == order
            )
            used += quantity
            accepted += 1
        else:
            try:
                service.confirm_order(
                    actor,
                    f"order-{index}",
                    "customer",
                    [(product.id, quantity)],
                    PaymentMode.PREPAID,
                )
            except DomainError as exc:
                assert exc.code == "insufficient_stock"
            else:
                raise AssertionError("Oversold stock")
        with repo.transaction("seller") as data:
            stored = data.products[product.id]
            assert stored.stock == stock
            assert stored.reserved == used
            assert 0 <= stored.reserved <= stored.stock
            assert len(data.orders) == accepted
