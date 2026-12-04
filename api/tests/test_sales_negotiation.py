import pytest

from api.domain.backend import BusinessSettings
from api.domain.jobs import JobKind, JobStatus
from api.domain.models import DomainError
from api.domain.sales import SalesItem, SalesRequest, SalesState
from api.services.commerce import CommerceService
from api.services.sales import SalesHandler
from api.services.sales_pricing import bounded_discount, percent_bps
from api.tests.test_messages import setup


@pytest.mark.parametrize(
    "text,bps", [("0", 0), ("5", 500), ("2.25", 225), ("100", 10000)]
)
def test_literal_percentage_is_exact(text: str, bps: int) -> None:
    assert percent_bps(text) == bps


@pytest.mark.parametrize("text", ["-1", "101", "1e2", "0.001", "NaN"])
def test_invalid_percentages_fail_closed(text: str) -> None:
    with pytest.raises(DomainError):
        percent_bps(text)


def test_discount_cannot_exceed_any_floor_or_seller_policy() -> None:
    assert bounded_discount([(150000, 140000), (200000, 198000)], 500, 2000) == 100
    assert bounded_discount([(150000, 140000)], 300, 500) == 300
    assert bounded_discount([(0, 0)], 500, 500) == 0
    for requested in range(0, 10001, 17):
        discount = bounded_discount([(10001, 9999)], 10000, requested)
        assert 0 <= discount <= requested
        assert (10001 * (10000 - discount) + 9999) // 10000 >= 9999


@pytest.mark.parametrize("policy_changes", [False, True])
def test_negotiated_confirmation_rechecks_policy_and_never_marks_paid(
    policy_changes: bool,
) -> None:
    messages, jobs, repo, owner = setup()
    commerce = CommerceService(repo, clock=messages.clock)
    product = commerce.create_product(owner, "p", "Box", 150000, 147000, 5)
    with repo.transaction(owner.seller_id) as data:
        data.business_settings = BusinessSettings(max_discount_bps=1000)

    class Extractor:
        def extract(
            self, text: str, catalog: list[dict[str, object]], previous: SalesState
        ) -> SalesRequest:
            return SalesRequest(
                items=[SalesItem(product_id=product.id, quantity=1)],
                payment_mode="PREPAID",
                language="ur",
                uncertain=False,
                negotiation=True,
                discount_percent="90",
            )

    jobs.handlers[JobKind.SALES_MESSAGE] = SalesHandler(messages, commerce, Extractor())
    initial = messages.ingest_text(
        owner, "quote", "conversation", "one", "Box please with discount"
    )
    jobs.run_once(owner, initial.id, "worker")
    conversation = messages.get_conversation(owner, "conversation")
    quote = SalesState.model_validate_json(conversation.sales_state or "{}")
    assert quote.discount_bps == 200 and quote.items[0].unit_price_paisa == 147000
    assert "آزمائشی" in (conversation.sales_reply or "")
    if policy_changes:
        with repo.transaction(owner.seller_id) as data:
            data.business_settings = BusinessSettings(max_discount_bps=0, version=2)
    confirmation = messages.ingest_text(
        owner, "confirm", "conversation", "two", "confirm " + str(quote.quote_id)
    )
    result = jobs.run_once(owner, confirmation.id, "worker")
    assert result is not None and result.status == JobStatus.SUCCEEDED
    with repo.transaction(owner.seller_id) as data:
        assert not data.allocations and not data.approvals
        if policy_changes:
            assert not data.orders and data.products[product.id].reserved == 0
        else:
            order = next(iter(data.orders.values()))
            assert (
                order.total_paisa == 147000 and order.payment_status.value == "AWAITING"
            )
