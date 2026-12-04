import asyncio
from dataclasses import replace
from unittest.mock import patch

import pytest
from pydantic import ValidationError
from starlette.types import Message, Receive, Scope, Send

from api.ai_contracts import ReceiptExtraction
from api.domain.models import Actor, DomainError, PaymentMode, PaymentStatus, Role
from api.security.admission import AdmissionMiddleware
from api.security.context import request_id
from api.security.streams import StreamLimits
from api.services.reconciliation import RuleReconciler
from api.tests.test_jobs import setup as job_setup
from api.tests.test_payments import CSV, TIME, ResolveSender, evidence, setup
from scripts.project import reliability, run


@pytest.mark.parametrize("naive", [False, True])
@pytest.mark.parametrize(
    "source,confidence,verified",
    [("reported", None, False), ("model", 8000, False), ("model", 10000, True)],
)
def test_duplicate_resolution_requires_trusted_sender_provenance(
    naive: bool, source: str, confidence: int | None, verified: bool
) -> None:
    payments, repo, owner, pid = setup()
    payments.reconciler = ResolveSender() if naive else RuleReconciler()
    payments.import_statement_csv(owner, "csv", CSV)
    one = payments.confirm_order(owner, "one", "first", [(pid, 1)], PaymentMode.PREPAID)
    two = payments.confirm_order(
        owner, "two", "second", [(pid, 1)], PaymentMode.PREPAID
    )
    payments.record_claim(
        owner, "first", one.id, one.version, evidence(sender_last4=None)
    )
    claim = payments.record_claim(
        owner,
        "second",
        two.id,
        two.version,
        replace(evidence(), sender_source=source, sender_confidence_bps=confidence),
    )
    result = payments.reconcile_claim(owner, "reconcile", claim.id, claim.version)
    assert (result.payment_status == PaymentStatus.VERIFIED) is verified
    with repo.transaction(owner.seller_id) as state:
        assert len(state.allocations) == int(verified)


@pytest.mark.parametrize("sender_confidence", [None, 8000, 10000])
def test_sender_confidence_is_required_and_retained(
    sender_confidence: int | None,
) -> None:
    scores = {"reference": 10000, "amount": 10000, "timestamp": 10000}
    if sender_confidence is None:
        with pytest.raises(ValidationError):
            ReceiptExtraction.model_validate(
                {
                    "reference": "TXN-A1",
                    "amount_paisa": 500000,
                    "timestamp": TIME,
                    "sender_last4": "1234",
                    "confidence_bps": scores,
                }
            )
    else:
        extracted = ReceiptExtraction.model_validate(
            {
                "reference": "TXN-A1",
                "amount_paisa": 500000,
                "timestamp": TIME,
                "sender_last4": "1234",
                "confidence_bps": scores | {"sender": sender_confidence},
            }
        )
        assert extracted.confidence_bps["sender"] == sender_confidence


def test_stream_user_tenant_limits_release_and_do_not_grow_unbounded() -> None:
    limits = StreamLimits()
    actor = Actor("owner", "seller", Role.OWNER)
    permits = [limits.acquire(actor) for _ in range(2)]
    with pytest.raises(DomainError) as capped:
        limits.acquire(actor)
    assert capped.value.status == 429
    permits += [limits.acquire(Actor("staff", "seller", Role.STAFF)) for _ in range(2)]
    with pytest.raises(DomainError):
        limits.acquire(Actor("another", "seller", Role.STAFF))
    for permit in permits:
        permit.release()
        permit.release()
    assert limits.active == 0 and not limits.users and not limits.tenants


def test_sse_transport_capacity_cannot_starve_health_or_ordinary_requests() -> None:
    async def scenario() -> None:
        opened: asyncio.Queue[None] = asyncio.Queue()

        async def downstream(scope: Scope, receive: Receive, send: Send) -> None:
            if scope["path"].endswith("/feed"):
                opened.put_nowait(None)
                await asyncio.Event().wait()
            else:
                await send(
                    {"type": "http.response.start", "status": 200, "headers": []}
                )
                await send({"type": "http.response.body", "body": b"ok"})

        async def receive() -> Message:
            return {"type": "http.request", "body": b"", "more_body": False}

        sent: list[Message] = []

        async def send(message: Message) -> None:
            sent.append(message)

        middleware = AdmissionMiddleware(downstream)
        scope: Scope = {
            "type": "http",
            "method": "GET",
            "path": "/sellers/seller/feed",
            "headers": [],
            "client": ("127.0.0.1", 1234),
            "state": {},
        }
        streams = []
        try:
            for _ in range(8):
                streams.append(
                    asyncio.create_task(middleware(dict(scope), receive, send))
                )
                await asyncio.wait_for(opened.get(), timeout=1)
            for path, expected in (
                ("/sellers/seller/feed", 503),
                ("/health", 200),
                ("/sellers/other/orders", 200),
            ):
                sent.clear()
                await middleware({**scope, "path": path}, receive, send)
                assert sent[0]["status"] == expected
        finally:
            for stream in streams:
                stream.cancel()
            await asyncio.gather(*streams, return_exceptions=True)
        assert middleware._streams == middleware._active == 0

    asyncio.run(scenario())


def test_reliability_runs_every_selected_scenario_in_twenty_processes() -> None:
    with patch("scripts.project.run") as execute:
        reliability()
    assert execute.call_count == 20
    assert all("--count=20" not in call.args[0] for call in execute.call_args_list)
    assert all("api/tests/domain" in call.args[0] for call in execute.call_args_list)


def test_emulator_process_does_not_receive_unrelated_session_or_cloud_secrets() -> None:
    with patch("scripts.project.subprocess.run") as execute:
        run(
            ["firebase.cmd", "--version"],
            env={
                "PATH": "",
                "SENSITIVE_RUNTIME": "private-runtime-marker",
                "GOOGLE_APPLICATION_CREDENTIALS": "private-path",
                "APP_ENV": "local",
                "DEMO_ENABLED": "true",
            },
        )
    environment = execute.call_args.kwargs["env"]
    assert "SENSITIVE_RUNTIME" not in environment
    assert "GOOGLE_APPLICATION_CREDENTIALS" not in environment
    assert environment["APP_ENV"] == "local" and environment["DEMO_ENABLED"] == "true"
    assert environment["CI"] == "true"


def test_audit_hashes_and_generated_context_survive_replay_without_duplication() -> (
    None
):
    payments, repo, owner, pid = setup()
    context = request_id.set("synthetic-request")
    try:
        order = payments.confirm_order(
            owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
        )
        assert (
            payments.confirm_order(
                owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
            )
            == order
        )
    finally:
        request_id.reset(context)
    with repo.transaction("seller") as state:
        event = state.audit[-1]
        assert event.request_id == event.correlation_id == "synthetic-request"
        assert (
            event.before_hash
            and event.after_hash
            and event.before_hash != event.after_hash
        )
        assert len(event.before_hash) == len(event.after_hash) == 64
        assert sum(e.action == "order.confirmed" for e in state.audit) == 1


def test_queued_work_retains_origin_correlation_on_audit_events() -> None:
    jobs, _, repo, owner, _, cid = job_setup()
    context = request_id.set("synthetic-origin")
    try:
        job = jobs.enqueue_reinvestigation(owner, "enqueue", cid, 1)
    finally:
        request_id.reset(context)
    assert job.correlation_id == "synthetic-origin"
    jobs.run_once(owner, job.id, "worker")
    with repo.transaction("seller") as state:
        events = [event for event in state.audit if event.target_id == job.id]
        assert len(events) >= 3
        assert all(
            event.correlation_id == "synthetic-origin" and event.run_id == job.id
            for event in events
        )
