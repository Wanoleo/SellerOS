import pytest
from cryptography.fernet import Fernet

from api.domain.jobs import JobKind, JobStatus
from api.domain.models import Actor, DomainError, Role
from api.security.sealed_text import SealedTextVault
from api.services.advisory import AdvisoryHandler, AdvisoryService
from api.services.insights import InsightService
from api.tests.test_messages import setup


class Reader:
    calls = 0

    def merchant(self, text: str) -> dict[str, object]:
        self.calls += 1
        assert "03001234567" not in text and "1234567890123456" not in text
        return {
            "rows": [
                {
                    "reference": "SYNTH-A1",
                    "amount_paisa": 150000,
                    "timestamp": "2026-12-04T09:00:00+00:00",
                    "sender_last4": None,
                }
            ],
            "warnings": [],
            "requires_confirmation": True,
        }

    def intent(self, text: str, language: str) -> str:
        self.calls += 1
        return "revenue"

    def restock(self, facts: list[dict[str, str | int | bool]], language: str) -> str:
        self.calls += 1
        return "Replenishment follows recorded fulfilled demand and available stock."


def test_advisory_is_private_idempotent_fenced_and_never_imports_merchant_rows() -> (
    None
):
    _, jobs, repo, actor = setup()
    service = AdvisoryService(
        repo, jobs, SealedTextVault(Fernet(Fernet.generate_key())), clock=jobs.clock
    )
    reader = Reader()
    jobs.handlers[JobKind.BUSINESS_ADVISORY] = AdvisoryHandler(
        service, InsightService(repo, clock=jobs.clock), reader
    )
    source = "Received PKR 1500. Ref SYNTH-A1. Account 1234567890123456 Phone 03001234567 at 2026-12-04T09:00:00Z"
    request = service.submit(actor, "request", "merchant_text", source, "en")
    assert service.submit(actor, "request", "merchant_text", source, "en") == request
    with pytest.raises(DomainError):
        service.submit(actor, "request", "merchant_text", "Different content", "en")
    result = jobs.run_once(actor, request["run_id"], "worker")
    assert result is not None and result.status == JobStatus.SUCCEEDED
    review = service.result(actor, request["advisory_id"])
    assert review["result"]["requires_confirmation"] is True
    with repo.transaction(actor.seller_id) as data:
        assert not data.statement_rows and not data.orders and not data.allocations
        stored = data.advisory_requests[request["advisory_id"]]
        assert source not in repr(stored) and "SYNTH-A1" not in repr(stored)
    for person in [
        Actor("staff", actor.seller_id, Role.STAFF),
        Actor(actor.uid, "other", Role.OWNER),
    ]:
        with pytest.raises(DomainError):
            service.result(person, request["advisory_id"])
    assert reader.calls == 1
    with pytest.raises(DomainError):
        service.complete(actor, "illegal", stored.id, {"rows": []})


@pytest.mark.parametrize("task", ["copilot", "restock"])
def test_business_advisories_keep_code_owned_numbers_and_citations(task: str) -> None:
    _, jobs, repo, actor = setup()
    service = AdvisoryService(
        repo, jobs, SealedTextVault(Fernet(Fernet.generate_key())), clock=jobs.clock
    )
    jobs.handlers[JobKind.BUSINESS_ADVISORY] = AdvisoryHandler(
        service, InsightService(repo, clock=jobs.clock), Reader()
    )
    admitted = service.submit(actor, "ask", task, "How much did we earn today?", "en")
    result = jobs.run_once(actor, admitted["run_id"], "worker")
    assert result is not None and result.status == JobStatus.SUCCEEDED
    answer = service.result(actor, admitted["advisory_id"])["result"]
    assert answer is not None
    if task == "copilot":
        assert answer["numbers"]["fulfilled_revenue_paisa"] == 0
        assert answer["mode"] == "deterministic" and "citations" in answer
    else:
        assert answer["items"] == [] and answer["advisory_only"] is True
    with repo.transaction(actor.seller_id) as data:
        assert not data.orders and not data.allocations
