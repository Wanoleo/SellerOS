from dataclasses import replace

import pytest

from api.domain.jobs import JobKind, JobStatus
from api.domain.messages import (
    Conversation,
    ConversationReply,
    check_conversation_update,
)
from api.domain.models import DomainError
from api.domain.sales import SalesRequest, SalesState
from api.repo.codec import decode, encode
from api.services.commerce import CommerceService
from api.services.sales import SalesHandler
from api.tests.test_messages import setup
from api.tests.test_sales import Extractor


def test_takeover_prevents_model_calls_and_resume_invalidates_old_quotes() -> None:
    messages, jobs, repo, owner = setup()
    commerce = CommerceService(repo, clock=messages.clock)
    product = commerce.create_product(owner, "product", "Box", 150000, 140000, 10)
    extractor = Extractor(product.id)
    jobs.handlers[JobKind.SALES_MESSAGE] = SalesHandler(messages, commerce, extractor)
    current = messages.get_conversation(owner, "conversation")
    paused = messages.set_takeover(
        owner,
        "pause",
        current.id,
        current.version,
        True,
        "Seller handling this conversation",
    )
    job = messages.ingest_text(
        owner, "incoming", current.id, "message", "2 boxes prepaid"
    )
    result = jobs.run_once(owner, job.id, "worker")
    assert result is not None and result.status == JobStatus.SUCCEEDED
    assert extractor.calls == 0
    current = messages.get_conversation(owner, current.id)
    messages.reply_as_human(
        owner,
        "reply",
        current.id,
        current.version,
        "Please confirm your preferred product.",
    )
    current = messages.get_conversation(owner, current.id)
    assert current.replies[-1].source == "human"
    assert paused.human_takeover is True
    resumed = messages.set_takeover(
        owner, "resume", current.id, current.version, False, "Seller resumes automation"
    )
    assert not resumed.human_takeover
    assert SalesState.model_validate_json(resumed.sales_state or "{}").quote_id is None
    with repo.transaction(owner.seller_id) as data:
        assert not data.orders and not data.allocations and not data.approvals


def test_assistant_history_roundtrips_and_cannot_be_rewritten() -> None:
    messages, _, _, owner = setup()
    current = messages.get_conversation(owner, "conversation")
    reply = ConversationReply(
        "reply", "Test reply", "agent", messages.clock.now(), "source-message"
    )
    updated = replace(current, replies=(reply,), version=current.version + 1)
    check_conversation_update(current, updated)
    assert decode(Conversation, encode(updated)) == updated
    with pytest.raises(DomainError):
        check_conversation_update(
            updated, replace(updated, replies=(), version=updated.version + 1)
        )


def test_takeover_requires_reason_and_current_version() -> None:
    messages, _, _, owner = setup()
    current = messages.get_conversation(owner, "conversation")
    for version, reason in [(99, "Seller review"), (current.version, " ")]:
        with pytest.raises(DomainError):
            messages.set_takeover(
                owner, f"pause-{version}", current.id, version, True, reason
            )


def test_takeover_during_extraction_cannot_commit_an_agent_reply() -> None:
    messages, jobs, repo, owner = setup()
    commerce = CommerceService(repo, clock=messages.clock)
    product = commerce.create_product(owner, "product", "Box", 150000, 140000, 10)

    class RacingExtractor(Extractor):
        def extract(
            self, text: str, catalog: list[dict[str, object]], previous: SalesState
        ) -> SalesRequest:
            # A separate human request arrives while the external model is running.
            from api.services.execution import current_fence

            token = current_fence.set(None)
            try:
                current = messages.get_conversation(owner, "conversation")
                messages.set_takeover(
                    owner, "race", current.id, current.version, True, "Seller review"
                )
            finally:
                current_fence.reset(token)
            return super().extract(text, catalog, previous)

    jobs.handlers[JobKind.SALES_MESSAGE] = SalesHandler(
        messages, commerce, RacingExtractor(product.id)
    )
    job = messages.ingest_text(
        owner, "incoming", "conversation", "message", "2 boxes prepaid"
    )
    jobs.run_once(owner, job.id, "worker")
    current = messages.get_conversation(owner, "conversation")
    assert current.human_takeover and not current.replies
    with repo.transaction(owner.seller_id) as data:
        assert not data.orders and not data.allocations
