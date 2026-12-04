"""Generated request and transaction context; no caller-controlled correlation IDs."""

from contextvars import ContextVar

request_id: ContextVar[str | None] = ContextVar("selleros_request_id", default=None)
mutation_id: ContextVar[str | None] = ContextVar("selleros_mutation_id", default=None)
input_hash: ContextVar[str | None] = ContextVar("selleros_input_hash", default=None)
