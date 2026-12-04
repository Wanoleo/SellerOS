import asyncio
import math
from threading import Lock

from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from api.domain.models import DomainError, integer
from api.security.limits import BodyAccumulator, SlidingWindowLimiter


class AdmissionMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        *,
        max_bytes: int = 1_048_576,
        max_inflight: int = 32,
        max_streams: int = 8,
        body_timeout_seconds: float = 10,
        ip_limiter: SlidingWindowLimiter | None = None,
        allowed_origins: tuple[str, ...] = (),
    ) -> None:
        integer(max_bytes, minimum=1)
        integer(max_inflight, minimum=1)
        integer(max_streams, minimum=1)
        if (
            type(body_timeout_seconds) not in {int, float}
            or not math.isfinite(body_timeout_seconds)
            or not 0 < body_timeout_seconds <= 60
        ):
            raise ValueError(
                "Body timeout must be finite and between zero and 60 seconds"
            )
        self.body_timeout_seconds = body_timeout_seconds
        self.app, self.max_bytes, self.max_inflight = app, max_bytes, max_inflight
        self.ip_limiter = ip_limiter or SlidingWindowLimiter()
        self.allowed_origins = allowed_origins
        self._active = 0
        self._streams = 0
        self.max_streams = max_streams
        self._lock = Lock()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        admitted = False
        parts = scope.get("path", "").strip("/").split("/")
        stream = (
            scope.get("method") == "GET"
            and len(parts) == 3
            and parts[0] == "sellers"
            and parts[2] == "feed"
        )
        try:
            try:
                # Transport peer only; forwarded headers are not interpreted here.
                client = scope.get("client")
                self.ip_limiter.consume(client[0] if client else "unknown")
                with self._lock:
                    if (
                        self._streams >= self.max_streams
                        if stream
                        else self._active >= self.max_inflight
                    ):
                        raise DomainError(
                            "admission_unavailable", "Too many active requests", 503
                        )
                    if stream:
                        self._streams += 1
                    else:
                        self._active += 1
                    admitted = True
                lengths = [
                    v for k, v in scope["headers"] if k.lower() == b"content-length"
                ]
                transfer = any(
                    k.lower() == b"transfer-encoding" for k, _ in scope["headers"]
                )
                if len(lengths) > 1 or (lengths and transfer):
                    raise DomainError("malformed_body", "Ambiguous request length", 400)
                declared = None
                if lengths:
                    value = lengths[0]
                    if (
                        not value
                        or len(value) > 20
                        or any(c < 48 or c > 57 for c in value)
                    ):
                        raise DomainError(
                            "malformed_body", "Invalid request length", 400
                        )
                    declared = int(value)
                    if declared > self.max_bytes:
                        raise DomainError(
                            "request_too_large", "Request body limit exceeded", 413
                        )
                payload = await self._read_body(receive, declared)
                if payload is None:
                    return
            except DomainError as exc:
                response = JSONResponse(
                    {
                        "code": exc.code,
                        "message": exc.message,
                        "request_id": scope.get("state", {}).get("request_id", ""),
                        "details": {},
                    },
                    status_code=exc.status,
                    headers={"Retry-After": "60"}
                    if exc.status in (429, 503)
                    else {"Connection": "close"}
                    if exc.status == 408
                    else None,
                )
                origin = Headers(scope=scope).get("origin")
                if origin is not None and origin in self.allowed_origins:
                    response.headers["Access-Control-Allow-Origin"] = origin
                    response.headers["Access-Control-Expose-Headers"] = (
                        "X-Request-ID, Retry-After"
                    )
                    response.headers["Vary"] = "Origin"
                await response(scope, receive, send)
                return

            delivered = False

            async def replay() -> Message:
                nonlocal delivered
                if not delivered:
                    delivered = True
                    return {"type": "http.request", "body": payload, "more_body": False}
                return await receive()

            await self.app(scope, replay, send)
        finally:
            if admitted:
                with self._lock:
                    if stream:
                        self._streams -= 1
                    else:
                        self._active -= 1

    async def _read_body(self, receive: Receive, declared: int | None) -> bytes | None:
        body = BodyAccumulator(max_bytes=self.max_bytes)
        try:
            # One total deadline: a trickle of small chunks cannot reset it.
            async with asyncio.timeout(self.body_timeout_seconds):
                while True:
                    message = await receive()
                    if message["type"] == "http.disconnect":
                        return None
                    if message["type"] != "http.request":
                        raise DomainError(
                            "malformed_body", "Invalid request stream", 400
                        )
                    body.feed(message.get("body", b""))
                    if not message.get("more_body", False):
                        return body.finish(declared)
        except TimeoutError as exc:
            raise DomainError(
                "request_timeout", "Request body deadline exceeded", 408
            ) from exc
