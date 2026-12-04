import pytest

from api.domain.jobs import JobKind, JobStatus
from api.domain.sales import SalesState
from api.integration.test_message_ingestion_integration import environment
from api.repo.firestore import FirestoreRepository
from api.services.commerce import CommerceService
from api.services.sales import SalesHandler
from api.tests.test_sales import Extractor


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_persisted_quote_confirms_once_after_worker_restart(storage: str) -> None:
    messages, jobs, owner = environment(storage)
    try:
        commerce = CommerceService(messages.repo, clock=messages.clock)
        product = commerce.create_product(
            owner, "p", "Synthetic Box", 150000, 140000, 3
        )
        extractor = Extractor(product.id)
        jobs.handlers[JobKind.SALES_MESSAGE] = SalesHandler(
            messages, commerce, extractor
        )
        request = messages.ingest_text(
            owner, "request", "conversation", "one", "2 boxes prepaid"
        )
        quoted = jobs.run_once(owner, request.id, "worker")
        assert quoted is not None and quoted.status == JobStatus.SUCCEEDED
        conversation = messages.get_conversation(owner, "conversation")
        state = SalesState.model_validate_json(conversation.sales_state or "{}")
        assert state.quote_id is not None
        # New handler instance reads the quote from storage, never process memory.
        jobs.handlers[JobKind.SALES_MESSAGE] = SalesHandler(
            messages, commerce, Extractor("must-not-be-called")
        )
        confirm = messages.ingest_text(
            owner, "confirm", "conversation", "two", "confirm " + state.quote_id
        )
        result = jobs.run_once(owner, confirm.id, "restarted-worker")
        assert result is not None and result.status == JobStatus.SUCCEEDED
        conversation = messages.get_conversation(owner, "conversation")
        assert conversation.sales_order_id == result.result_ref
        order = commerce.get_order(owner, result.result_ref or "missing")
        assert (
            order.customer_id == conversation.customer_id
            and order.total_paisa == 300000
        )
        assert commerce.list_products(owner)[0].reserved == 2
        assert jobs.run_once(owner, confirm.id, "worker") is None
    finally:
        if isinstance(messages.repo, FirestoreRepository):
            messages.repo.client.close()
