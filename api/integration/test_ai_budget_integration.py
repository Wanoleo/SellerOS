"""Fenced AI budgets persist across worker instances in the emulator."""

import pytest

from api.domain.jobs import JobFence, JobKind
from api.integration.test_job_outbox_integration import environment
from api.llm.gateway import GeminiGateway, GeminiReceiptExtractor
from api.repo.firestore import FirestoreRepository
from api.services.execution import current_fence
from api.services.jobs import NeedsHumanJobError
from api.tests.test_live_gateway import Transport, receipt


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_ai_attempt_budget_survives_worker_restart(storage: str) -> None:
    jobs, _payments, repo, actor, clock, _existing = environment(storage)
    try:
        job = repo.run(
            actor.seller_id,
            lambda uow: jobs.stage_job(
                uow, actor, "receipt-budget", JobKind.EXTRACT_RECEIPT, "submission", 1
            ),
        )
        leased = jobs.lease(actor, job.id, "worker")
        assert leased is not None and leased.lease_token is not None
        transport = Transport(receipt())
        first = GeminiGateway(repo, transport, clock=clock, daily_calls=1)
        restarted = GeminiGateway(repo, transport, clock=clock, daily_calls=1)
        token = current_fence.set(JobFence(actor.seller_id, job.id, leased.lease_token))
        try:
            GeminiReceiptExtractor(first).extract(b"\x89PNG\r\n\x1a\nsynthetic")
            with pytest.raises(NeedsHumanJobError):
                GeminiReceiptExtractor(restarted).extract(b"\x89PNG\r\n\x1a\nsynthetic")
        finally:
            current_fence.reset(token)
        window = repo.run(actor.seller_id, lambda uow: uow.get_rate_window("ai_daily"))
        assert window is not None and window.count == 1
        assert len(transport.calls) == 1
    finally:
        if isinstance(repo, FirestoreRepository):
            repo.client.close()
