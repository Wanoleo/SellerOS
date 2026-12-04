from api.domain.jobs import JobKind, JobStatus
from api.domain.sales import SalesState
from api.services.commerce import CommerceService
from api.services.sales import SalesHandler
from api.tests.test_messages import setup
from api.tests.test_sales import Extractor


def test_second_order_requires_new_quote_and_keeps_first_order_history() -> None:
    messages, jobs, repo, actor = setup()
    commerce = CommerceService(repo, clock=messages.clock)
    product = commerce.create_product(actor, "p", "Box", 150000, 140000, 10)
    extractor = Extractor(product.id)
    handler = SalesHandler(messages, commerce, extractor)
    jobs.handlers[JobKind.SALES_MESSAGE] = handler

    def send(key: str, text: str) -> None:
        job = messages.ingest_text(actor, key, "conversation", key, text)
        outcome = jobs.run_once(actor, job.id, "worker")
        assert outcome is not None and outcome.status == JobStatus.SUCCEEDED

    send("one", "2 boxes prepaid")
    first_quote = SalesState.model_validate_json(
        messages.get_conversation(actor, "conversation").sales_state or "{}"
    )
    send("first-confirm", "confirm " + str(first_quote.quote_id))
    first = messages.get_conversation(actor, "conversation").sales_order_id
    send("duplicate", "confirm " + str(first_quote.quote_id))
    assert messages.get_conversation(actor, "conversation").sales_order_id == first
    send("new", "new order")
    send("two", "2 boxes prepaid")
    second_quote = SalesState.model_validate_json(
        messages.get_conversation(actor, "conversation").sales_state or "{}"
    )
    assert second_quote.quote_id and second_quote.quote_id != first_quote.quote_id
    send("stale", "confirm " + str(first_quote.quote_id))
    with repo.transaction(actor.seller_id) as data:
        assert len(data.orders) == 1
    send("new-again", "new order")
    send("fresh", "2 boxes prepaid")
    quote = SalesState.model_validate_json(
        messages.get_conversation(actor, "conversation").sales_state or "{}"
    )
    send("second-confirm", "confirm " + str(quote.quote_id))
    conversation = messages.get_conversation(actor, "conversation")
    assert conversation.sales_order_id != first
    assert {r.order_id for r in conversation.replies if r.order_id} == {
        first,
        conversation.sales_order_id,
    }
    with repo.transaction(actor.seller_id) as data:
        assert len(data.orders) == 2 and data.products[product.id].reserved == 4
        assert not data.allocations and not data.approvals
