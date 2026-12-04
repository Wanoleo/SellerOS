from api.domain.jobs import JobKind, JobStatus
from api.domain.sales import SalesItem, SalesRequest, SalesState
from api.services.commerce import CommerceService
from api.services.sales import SalesHandler
from api.tests.test_messages import setup


def test_product_question_reports_code_owned_prices_without_order_or_quote() -> None:
    messages, jobs, repo, actor = setup()
    commerce = CommerceService(repo, clock=messages.clock)
    product = commerce.create_product(actor, "p", "Box", 150050, 140000, 5)

    class Extractor:
        def extract(
            self, text: str, catalog: list[dict[str, object]], previous: SalesState
        ) -> SalesRequest:
            return SalesRequest(
                items=[SalesItem(product_id=product.id, quantity=5)],
                payment_mode="PREPAID",
                language="en",
                uncertain=False,
                intent="product_info",
            )

    jobs.handlers[JobKind.SALES_MESSAGE] = SalesHandler(messages, commerce, Extractor())
    job = messages.ingest_text(
        actor,
        "incoming",
        "conversation",
        "client",
        "What is the price and availability?",
    )
    result = jobs.run_once(actor, job.id, "worker")
    assert result is not None and result.status == JobStatus.SUCCEEDED
    conversation = messages.get_conversation(actor, "conversation")
    assert "1,500.50" in str(conversation.sales_reply) and "5" in str(
        conversation.sales_reply
    )
    assert (
        SalesState.model_validate_json(conversation.sales_state or "{}").quote_id
        is None
    )
    with repo.transaction(actor.seller_id) as data:
        assert not data.orders and data.products[product.id].reserved == 0
