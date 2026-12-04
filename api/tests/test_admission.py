import asyncio

import pytest
from starlette.types import Message, Receive, Scope, Send

from api.security.admission import AdmissionMiddleware
from api.security.limits import SlidingWindowLimiter


async def asgi_request(
    app: AdmissionMiddleware,
    *,
    chunks: list[Message] | None = None,
    headers: list[tuple[bytes, bytes]] | None = None,
) -> list[Message]:
    incoming = iter(chunks or [{"type": "http.request", "body": b"abc"}])
    result: list[Message] = []
    scope: Scope = {
        "type": "http",
        "client": ("127.0.0.1", 1),
        "headers": headers or [],
        "state": {"request_id": "server-id"},
    }

    async def receive() -> Message:
        return next(incoming)

    async def send(message: Message) -> None:
        result.append(message)

    await app(scope, receive, send)
    return result


def request(
    app: AdmissionMiddleware,
    *,
    chunks: list[Message] | None = None,
    headers: list[tuple[bytes, bytes]] | None = None,
) -> list[Message]:
    return asyncio.run(asgi_request(app, chunks=chunks, headers=headers))


async def endpoint(scope: Scope, receive: Receive, send: Send) -> None:
    assert (await receive())["body"] == b"abc"
    await send({"type": "http.response.start", "status": 204, "headers": []})
    await send({"type": "http.response.body", "body": b""})


def test_chunked_body_is_replayed_once() -> None:
    app = AdmissionMiddleware(endpoint, max_bytes=3)
    result = request(
        app,
        chunks=[
            {"type": "http.request", "body": b"a", "more_body": True},
            {"type": "http.request", "body": b"bc"},
        ],
    )
    assert result[0]["status"] == 204


@pytest.mark.parametrize(
    "headers,status",
    [
        ([(b"content-length", b"4")], 413),
        ([(b"content-length", b"+3")], 400),
        ([(b"content-length", b"3"), (b"content-length", b"3")], 400),
        ([(b"content-length", b"3"), (b"transfer-encoding", b"chunked")], 400),
        ([(b"content-length", b"2")], 400),
    ],
)
def test_bad_length_rejected(headers: list[tuple[bytes, bytes]], status: int) -> None:
    result = request(AdmissionMiddleware(endpoint, max_bytes=3), headers=headers)
    assert result[0]["status"] == status
    assert b"server-id" in result[1]["body"]


def test_actual_body_size_and_ip_limit_are_enforced_and_recover() -> None:
    now = [0.0]
    app = AdmissionMiddleware(
        endpoint,
        max_bytes=2,
        ip_limiter=SlidingWindowLimiter(limit=1, now=lambda: now[0]),
    )
    assert request(app)[0]["status"] == 413
    limited = request(app)
    assert limited[0]["status"] == 429
    assert (b"retry-after", b"60") in limited[0]["headers"]
    now[0] = 61
    assert request(app)[0]["status"] == 413


def test_inflight_backpressure_and_release() -> None:
    nested: list[Message] = []

    async def busy(scope: Scope, receive: Receive, send: Send) -> None:
        nested.extend(await asgi_request(app))
        await endpoint(scope, receive, send)

    app = AdmissionMiddleware(busy, max_inflight=1)
    assert request(app)[0]["status"] == 204
    assert nested[0]["status"] == 503
    # A new outer request is admitted after the first releases its slot.
    assert request(app)[0]["status"] == 204


def test_disconnect_releases_admission_slot() -> None:
    app = AdmissionMiddleware(endpoint, max_inflight=1)
    assert request(app, chunks=[{"type": "http.disconnect"}]) == []
    assert request(app)[0]["status"] == 204


def test_rejection_cors_is_allowlisted() -> None:
    app = AdmissionMiddleware(
        endpoint, max_bytes=2, allowed_origins=("https://synthetic.example",)
    )
    response = request(app, headers=[(b"origin", b"https://synthetic.example")])
    assert (b"access-control-allow-origin", b"https://synthetic.example") in response[
        0
    ]["headers"]
    denied = request(app, headers=[(b"origin", b"https://other.invalid")])
    assert not any(k == b"access-control-allow-origin" for k, _ in denied[0]["headers"])
