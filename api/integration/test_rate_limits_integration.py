from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier
from uuid import uuid4

import pytest

from api.domain.models import Actor, DomainError, Role
from api.repo.base import Repository
from api.repo.firestore import FirestoreRepository
from api.repo.local import emulator_repository
from api.repo.memory import MemoryRepository
from api.security.limits import ApiLimits


class Clock:
    def __init__(self) -> None:
        self.value = datetime(2026, 12, 1, 7, tzinfo=UTC)

    def now(self) -> datetime:
        return self.value


def test_first_dashboard_burst_does_not_lose_quota_reservations() -> None:
    sid = "test-" + uuid4().hex
    repo = emulator_repository("demo-selleros-local")
    try:
        repo.client.collection("sellers").document(sid).collection("members").document(
            "owner"
        ).set({"role": "owner"})
        limiter = ApiLimits(repo, clock=Clock())
        actor = Actor("owner", sid, Role.OWNER)
        barrier = Barrier(6)

        def request(_: int) -> None:
            barrier.wait(timeout=10)
            limiter.consume(actor, write=False)

        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(request, range(6)))
        window = repo.run(sid, lambda uow: uow.get_rate_window("tenant_all"))
        assert window is not None and window.count == 6
    finally:
        repo.client.close()


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_quota_concurrency_restart_and_tenant_isolation(storage: str) -> None:
    sid, clock = "test-" + uuid4().hex, Clock()
    repo: Repository
    if storage == "firestore":
        database = emulator_repository("demo-selleros-local")
        for tenant in (sid, sid + "other"):
            database.client.collection("sellers").document(tenant).collection(
                "members"
            ).document("owner").set({"role": "owner"})
        repo = database
        second: Repository = FirestoreRepository(database.client)
    else:
        memory = MemoryRepository()
        memory.seed_member(sid, "owner", Role.OWNER)
        memory.seed_member(sid + "other", "owner", Role.OWNER)
        repo, second = memory, memory
    actor = Actor("owner", sid, Role.OWNER)
    workers = [ApiLimits(r, clock=clock, user_writes=3) for r in (repo, second)]

    def attempt(index: int) -> bool:
        try:
            workers[index % 2].consume(actor, write=True)
            return True
        except DomainError as exc:
            assert exc.status in (429, 503)
            return False

    with ThreadPoolExecutor(max_workers=4) as pool:
        accepted = sum(pool.map(attempt, range(12)))
    # Exhausted transaction conflicts fail closed; committed count never exceeds quota.
    assert 1 <= accepted <= 3
    restarted = ApiLimits(second, clock=clock, user_writes=3)
    for _ in range(3 - accepted):
        restarted.consume(actor, write=True)
    with pytest.raises(DomainError) as limited:
        restarted.consume(actor, write=True)
    assert limited.value.status == 429
    restarted.consume(Actor("owner", sid + "other", Role.OWNER), write=True)
    clock.value += timedelta(minutes=1)
    restarted.consume(actor, write=True)
    with pytest.raises(DomainError):
        restarted.consume(Actor("unknown", sid, Role.OWNER), write=True)
