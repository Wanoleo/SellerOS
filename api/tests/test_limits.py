import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier, Lock

import pytest

from api.domain.limits import RateWindow, check_window_update
from api.domain.models import Actor, DomainError, Role
from api.repo.base import UnitOfWork
from api.repo.codec import decode, encode
from api.repo.memory import MemoryRepository
from api.security.limits import ApiLimits, BodyAccumulator, SlidingWindowLimiter


def test_independent_limiters_serialize_same_tenant_before_durable_reservation() -> (
    None
):
    class ObservedRepository(MemoryRepository):
        def __init__(self) -> None:
            super().__init__()
            self.active = 0
            self.maximum = 0
            self.observation = Lock()

        def run[T](self, seller_id: str, work: Callable[[UnitOfWork], T]) -> T:
            with self.observation:
                self.active += 1
                self.maximum = max(self.maximum, self.active)
            try:
                time.sleep(0.01)
                return super().run(seller_id, work)
            finally:
                with self.observation:
                    self.active -= 1

    repo = ObservedRepository()
    repo.seed_member("seller", "owner", Role.OWNER)
    actor = Actor("owner", "seller", Role.OWNER)
    barrier = Barrier(6)

    def request(_: int) -> None:
        barrier.wait(timeout=5)
        ApiLimits(repo, clock=Clock()).consume(actor, write=False)

    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(request, range(6)))
    assert repo.maximum == 1
    with repo.transaction("seller") as data:
        assert data.rate_windows["tenant_all"].count == 6


class Clock:
    def __init__(self) -> None:
        self.value = datetime(2026, 12, 1, 7, tzinfo=UTC)

    def now(self) -> datetime:
        return self.value


class ConflictingQuotaRepository(MemoryRepository):
    def __init__(self, failures: int, code: str = "transaction_conflict") -> None:
        super().__init__()
        self.failures, self.code, self.calls = failures, code, 0

    def run[T](self, seller_id: str, work: Callable[[UnitOfWork], T]) -> T:
        self.calls += 1
        if self.calls <= self.failures:
            raise DomainError(self.code, "Synthetic transaction failure", 409)
        return super().run(seller_id, work)


def test_quota_conflicts_retry_without_double_charging(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    delays: list[float] = []
    monkeypatch.setattr("api.security.limits.time.sleep", delays.append)
    repo = ConflictingQuotaRepository(2)
    repo.seed_member("seller", "owner", Role.OWNER)
    limits = ApiLimits(repo, clock=Clock(), user_reads=1)
    limits.consume(Actor("owner", "seller", Role.OWNER), write=False)
    assert repo.calls == 3 and len(delays) == 2
    with repo.transaction("seller") as data:
        assert len(data.rate_windows) == 2
        assert all(window.count == 1 for window in data.rate_windows.values())
    with pytest.raises(DomainError) as limited:
        limits.consume(Actor("owner", "seller", Role.OWNER), write=False)
    assert limited.value.status == 429 and repo.calls == 4
    assert len(delays) == 2


def test_quota_conflict_retries_are_bounded_and_fail_closed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    delays: list[float] = []
    monkeypatch.setattr("api.security.limits.time.sleep", delays.append)
    repo = ConflictingQuotaRepository(99)
    repo.seed_member("seller", "owner", Role.OWNER)
    with pytest.raises(DomainError) as unavailable:
        ApiLimits(repo, clock=Clock()).consume(
            Actor("owner", "seller", Role.OWNER), write=False
        )
    assert unavailable.value.code == "quota_unavailable"
    assert unavailable.value.status == 503
    assert repo.calls == 3 and len(delays) == 2
    with repo.transaction("seller") as data:
        assert not data.rate_windows


def test_quota_does_not_retry_other_database_failures() -> None:
    repo = ConflictingQuotaRepository(99, "database_unavailable")
    repo.seed_member("seller", "owner", Role.OWNER)
    with pytest.raises(DomainError) as unavailable:
        ApiLimits(repo, clock=Clock()).consume(
            Actor("owner", "seller", Role.OWNER), write=False
        )
    assert unavailable.value.code == "database_unavailable" and repo.calls == 1


def test_upload_budget_is_stricter_and_reserved_atomically() -> None:
    repo = MemoryRepository()
    repo.seed_member("seller", "owner", Role.OWNER)
    actor = Actor("owner", "seller", Role.OWNER)
    limits = ApiLimits(repo, clock=Clock(), user_uploads=1)
    limits.consume(actor, write=True, upload=True)
    with pytest.raises(DomainError) as denied:
        limits.consume(actor, write=True, upload=True)
    assert denied.value.status == 429
    with repo.transaction("seller") as data:
        assert len(data.rate_windows) == 3
        assert all(window.count == 1 for window in data.rate_windows.values())


def test_ip_window_and_bounded_key_memory() -> None:
    current = [0.0]
    limiter = SlidingWindowLimiter(limit=2, max_keys=2, now=lambda: current[0])
    limiter.consume("one")
    limiter.consume("one")
    with pytest.raises(DomainError) as rate:
        limiter.consume("one")
    assert rate.value.status == 429
    limiter.consume("two")
    with pytest.raises(DomainError) as capacity:
        limiter.consume("three")
    assert capacity.value.status == 503
    current[0] += 61
    limiter.consume("three")
    assert limiter.key_count <= 2


def test_atomic_user_and_tenant_budgets() -> None:
    repo, clock = MemoryRepository(), Clock()
    repo.seed_member("seller", "owner", Role.OWNER)
    actor = Actor("owner", "seller", Role.OWNER)
    limits = ApiLimits(repo, clock=clock, user_writes=3, tenant_requests=100)

    def attempt(_: int) -> bool:
        try:
            limits.consume(actor, write=True)
            return True
        except DomainError as exc:
            assert exc.status == 429
            return False

    with ThreadPoolExecutor(max_workers=8) as pool:
        assert sum(pool.map(attempt, range(20))) == 3
    clock.value += timedelta(minutes=1)
    limits.consume(actor, write=True)


def test_rate_and_clock_rollback_do_not_reset_budget() -> None:
    repo, clock = MemoryRepository(), Clock()
    repo.seed_member("seller", "owner", Role.OWNER)
    actor = Actor("owner", "seller", Role.OWNER)
    limits = ApiLimits(repo, clock=clock, user_writes=1, tenant_requests=100)
    limits.consume(actor, write=True)
    clock.value -= timedelta(seconds=30)
    with pytest.raises(DomainError):
        limits.consume(actor, write=True)
    with repo.transaction("seller") as data:
        assert len(data.rate_windows) == 2
        assert all(window.count == 1 for window in data.rate_windows.values())


def test_rate_budget_checks_membership_and_role() -> None:
    repo = MemoryRepository()
    repo.seed_member("seller", "staff", Role.STAFF)
    limits = ApiLimits(repo)
    for actor in (
        Actor("staff", "seller", Role.OWNER),
        Actor("staff", "other", Role.STAFF),
    ):
        with pytest.raises(DomainError):
            limits.consume(actor, write=True)


def test_body_rejects_oversize_before_copying() -> None:
    body = BodyAccumulator(max_bytes=5, max_chunks=3)
    body.feed(b"abc")
    with pytest.raises(DomainError) as error:
        body.feed(b"def")
    assert error.value.status == 413 and body.size == 3
    assert body.finish(3) == b"abc"


def test_body_counts_empty_chunks_and_checks_declared_length() -> None:
    body = BodyAccumulator(max_bytes=10, max_chunks=2)
    body.feed(b"")
    body.feed(b"a")
    with pytest.raises(DomainError):
        body.feed(b"")
    with pytest.raises(DomainError) as error:
        body.finish(2)
    assert error.value.status == 400


def test_tenant_quota_is_shared_and_failure_does_not_charge_user() -> None:
    repo = MemoryRepository()
    for uid in ("one", "two"):
        repo.seed_member("seller", uid, Role.OWNER)
    limits = ApiLimits(repo, tenant_requests=1)
    limits.consume(Actor("one", "seller", Role.OWNER), write=False)
    with pytest.raises(DomainError) as error:
        limits.consume(Actor("two", "seller", Role.OWNER), write=False)
    assert error.value.status == 429
    with repo.transaction("seller") as data:
        assert len(data.rate_windows) == 2


def test_rate_window_storage_validation_and_update_guards() -> None:
    window = RateWindow("quota", 10, 2, 2)
    assert decode(RateWindow, encode(window)) == window
    for fields in ({"count": True}, {"bucket": -1}, {"version": 0}, {"count": 1.5}):
        with pytest.raises(DomainError):
            decode(RateWindow, encode(window) | fields)
    for bad in (
        RateWindow("quota", 9, 1, 3),
        RateWindow("quota", 10, 1, 3),
        RateWindow("quota", 11, 1, 4),
    ):
        with pytest.raises(DomainError):
            check_window_update(window, bad)
    check_window_update(window, RateWindow("quota", 11, 1, 3))


def test_http_auth_dependency_charges_separate_read_and_write_budgets() -> None:
    from fastapi import Request
    from fastapi.security import HTTPAuthorizationCredentials

    from api.app import create_app
    from api.http import actor as authenticate
    from api.services.commerce import CommerceService
    from api.settings import Settings

    class Verifier:
        def verify(self, token: str) -> str:
            return "owner"

    repo = MemoryRepository()
    repo.seed_member("seller", "owner", Role.OWNER)
    app = create_app(
        Settings(app_env="test"),
        commerce=CommerceService(repo),
        token_verifier=Verifier(),
    )
    app.state.api_limits = ApiLimits(repo, clock=Clock(), user_reads=1, user_writes=1)
    credentials = HTTPAuthorizationCredentials(
        scheme="Bearer", credentials="synthetic-token"
    )
    for method in ("GET", "POST"):
        request = Request({"type": "http", "app": app, "method": method})
        assert authenticate("seller", request, credentials).uid == "owner"
        with pytest.raises(DomainError) as limited:
            authenticate("seller", request, credentials)
        assert limited.value.status == 429
