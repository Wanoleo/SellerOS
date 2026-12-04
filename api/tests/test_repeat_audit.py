import asyncio
from unittest.mock import patch

import pytest
from pydantic import ValidationError
from starlette.types import Message, Receive, Scope, Send

from api.backend_http import OrderRequest
from api.domain.models import Actor, PaymentMode
from api.repo.base import UnitOfWork
from api.security.admission import AdmissionMiddleware
from api.tests.test_payments import setup


def test_action_hashes_include_the_actions_graph_provenance() -> None:
    payments, _, owner, pid = setup()
    original = payments._audit

    def capture(uow: UnitOfWork, actor: Actor, action: str, target: str) -> None:
        with patch.object(uow, "append_audit", wraps=uow.append_audit) as appended:
            original(uow, actor, action, target)
        record = appended.call_args.args[0]
        assert (record.before_hash, record.after_hash) == uow.audit_hashes()

    with patch.object(payments, "_audit", side_effect=capture):
        payments.confirm_order(
            owner, "audit-coverage", "customer", [(pid, 1)], PaymentMode.COD
        )


@pytest.mark.parametrize("confirmation", [1, 1.0, "true", False, None])
def test_order_confirmation_requires_explicit_json_true(confirmation: object) -> None:
    with pytest.raises(ValidationError):
        OrderRequest.model_validate(
            {
                "customer_id": "synthetic-customer",
                "items": [{"product_id": "product", "quantity": 1}],
                "payment_mode": "COD",
                "confirmed": confirmation,
            }
        )


@pytest.mark.parametrize("timeout", [0, -1, float("nan"), float("inf"), True, 61])
def test_invalid_body_deadlines_are_rejected(timeout: float) -> None:
    async def downstream(scope: Scope, receive: Receive, send: Send) -> None:
        pass

    with pytest.raises(ValueError):
        AdmissionMiddleware(downstream, body_timeout_seconds=timeout)


@pytest.mark.parametrize("path", ["/health", "/sellers/seller/feed"])
def test_stalled_body_times_out_and_releases_its_admission_slot(path: str) -> None:
    async def scenario() -> None:
        sent: list[Message] = []

        async def downstream(scope: Scope, receive: Receive, send: Send) -> None:
            await send({"type": "http.response.start", "status": 204, "headers": []})
            await send({"type": "http.response.body", "body": b""})

        async def stalled() -> Message:
            await asyncio.Event().wait()
            raise AssertionError("Unreachable")

        async def immediate() -> Message:
            return {"type": "http.request", "body": b"", "more_body": False}

        async def send(message: Message) -> None:
            sent.append(message)

        middleware = AdmissionMiddleware(downstream, max_inflight=1, max_streams=1)
        middleware.body_timeout_seconds = 0.02
        scope: Scope = {
            "type": "http",
            "method": "GET",
            "path": path,
            "headers": [],
            "client": ("127.0.0.1", 1),
            "state": {"request_id": "synthetic-timeout"},
        }
        await asyncio.wait_for(middleware(scope, stalled, send), timeout=1)
        assert sent[0]["status"] == 408
        assert (b"connection", b"close") in sent[0]["headers"]
        assert b"synthetic-timeout" in sent[1]["body"]
        assert middleware._active == middleware._streams == 0
        sent.clear()
        await middleware(scope, immediate, send)
        assert sent[0]["status"] == 204

    asyncio.run(scenario())


def test_body_deadline_does_not_reset_for_each_small_chunk() -> None:
    async def scenario() -> None:
        chunks = 0
        sent: list[Message] = []

        async def receive() -> Message:
            nonlocal chunks
            await asyncio.sleep(0.01)
            chunks += 1
            return {"type": "http.request", "body": b"x", "more_body": chunks < 50}

        async def send(message: Message) -> None:
            sent.append(message)

        async def downstream(scope: Scope, receive: Receive, send: Send) -> None:
            await send({"type": "http.response.start", "status": 204, "headers": []})
            await send({"type": "http.response.body", "body": b""})

        middleware = AdmissionMiddleware(downstream)
        middleware.body_timeout_seconds = 0.04
        await asyncio.wait_for(
            middleware({"type": "http", "headers": [], "state": {}}, receive, send),
            timeout=2,
        )
        assert sent[0]["status"] == 408
        assert chunks < 50 and middleware._active == 0

    asyncio.run(scenario())
