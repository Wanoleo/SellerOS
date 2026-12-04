from datetime import timedelta
from typing import Any, cast

from api.domain.jobs import JobKind
from api.repo.memory import MemoryRepository
from api.security.sealed_text import SealedTextVault
from api.services.advisory import AdvisoryHandler, AdvisoryService
from api.services.insights import InsightService
from api.services.jobs import JobService
from api.tests.test_backend_owned_features import environment
from api.tests.test_business_advisory import Reader


def test_retention_and_export_include_private_advisories_without_replay_copies() -> (
    None
):
    payments, _, customers, privacy, owner, clock = environment()
    jobs = JobService(payments.repo, clock=clock)
    service = AdvisoryService(
        payments.repo, jobs, SealedTextVault(customers.vault.fernet), clock=clock
    )
    jobs.handlers[JobKind.BUSINESS_ADVISORY] = AdvisoryHandler(
        service, InsightService(payments.repo, clock=clock), Reader()
    )
    ids = service.submit(
        owner, "private", "copilot", "Synthetic private question", "en"
    )
    jobs.run_once(owner, ids["run_id"], "worker")
    export = privacy.export(owner, "advisory_requests")
    items = cast(list[dict[str, Any]], export["items"])
    assert items[0]["input"]["text"] == "Synthetic private question"
    assert isinstance(payments.repo, MemoryRepository)
    with payments.repo.transaction(owner.seller_id) as data:
        record = data.advisory_requests[ids["advisory_id"]]
        assert record.output_sealed is not None
        assert record.input_sealed not in str(data.idempotency)
        assert record.output_sealed not in str(data.idempotency)
    clock.value += timedelta(days=privacy.get_policy(owner).chat_days + 1)
    plan = privacy.purge_expired(owner, "retire", 1)
    assert plan.status == "complete" and plan.advisory_ids == (ids["advisory_id"],)
    with payments.repo.transaction(owner.seller_id) as data:
        assert not data.advisory_requests
