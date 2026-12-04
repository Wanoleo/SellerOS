"""Bounded, resumable SSE over the durable seller audit sequence."""

import asyncio
import json
from collections.abc import AsyncIterator
from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Header, Query, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool
from starlette.types import Receive, Scope, Send

from api.backend_http import Ops, Who
from api.domain.models import DomainError
from api.security.streams import StreamLimits, StreamPermit

router = APIRouter(prefix="/sellers/{sid}")


class FeedResponse(StreamingResponse):
    permit: StreamPermit

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        try:
            await super().__call__(scope, receive, send)
        finally:
            self.permit.release()


@router.get(
    "/feed",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/event-stream": {"schema": {"type": "string"}}}}},
)
async def feed(
    request: Request,
    who: Who,
    backend: Ops,
    after: Annotated[int, Query(ge=0, le=9_007_199_254_740_991)] = 0,
    last_event_id: Annotated[str | None, Header(max_length=16)] = None,
) -> StreamingResponse:
    if last_event_id is not None:
        if not last_event_id.isascii() or not last_event_id.isdecimal():
            raise DomainError("invalid_cursor", "Invalid activity cursor", 422)
        cursor = int(last_event_id)
        if cursor > 9_007_199_254_740_991 or (after and after != cursor):
            raise DomainError("invalid_cursor", "Activity cursors disagree", 422)
    else:
        cursor = after
    # Authorize and load before sending 200 headers; failures retain normal error contracts.
    initial = await run_in_threadpool(backend.activity, who, cursor, 50)

    async def events() -> AsyncIterator[str]:
        nonlocal cursor
        batch = initial
        delivered = 0
        for _ in range(30):
            if await request.is_disconnected():
                return
            for event in batch:
                data = json.dumps(
                    jsonable_encoder(asdict(event)),
                    ensure_ascii=True,
                    separators=(",", ":"),
                )
                cursor = event.sequence
                yield f"id: {cursor}\nevent: audit\ndata: {data}\n\n"
                delivered += 1
                if delivered >= 100:
                    return
            yield ": heartbeat\n\n"
            await asyncio.sleep(1)
            try:
                # Recheck membership on every poll; revocation closes the stream.
                batch = await run_in_threadpool(
                    backend.activity, who, cursor, min(50, 100 - delivered)
                )
            except DomainError:
                yield "event: reconnect\ndata: {}\n\n"
                return

    limits: StreamLimits = request.app.state.stream_limits
    permit = limits.acquire(who)
    response = FeedResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
    response.permit = permit
    return response
