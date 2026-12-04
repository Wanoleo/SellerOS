import json
from typing import Any

import pytest

from api.domain.jobs import JobKind
from api.domain.models import DomainError
from api.llm.gateway import GeminiGateway, GeminiReceiptExtractor
from api.services.jobs import NeedsHumanJobError
from api.tests.test_live_gateway import leased as fenced_fixture
from api.tests.test_live_gateway import receipt

leased = fenced_fixture


class FunctionTransport:
    def __init__(self, name: str = "extract_receipt_observations") -> None:
        self.name = name
        self.calls: list[dict[str, Any]] = []

    def generate(self, *args: Any) -> bytes:
        raise AssertionError("Use the fixed Gemini function tool")

    def function_turn(
        self,
        system: str,
        contents: list[dict[str, object]],
        declarations: list[dict[str, object]],
        allowed: str,
    ) -> dict[str, object]:
        self.calls.append(
            {
                "system": system,
                "contents": contents,
                "declarations": declarations,
                "allowed": allowed,
            }
        )
        return {
            "role": "model",
            "parts": [{"functionCall": {"name": self.name, "args": receipt()}}],
        }


def test_receipt_function_call_extracts_only_and_preserves_deterministic_money(
    leased: tuple[Any, Any],
) -> None:
    original, _ = leased
    transport = FunctionTransport()
    gateway = GeminiGateway(original.repo, transport, clock=original.clock)
    result = GeminiReceiptExtractor(gateway).extract(b"\x89PNG\r\n\x1a\nsynthetic")
    assert result.amount_paisa == 150029
    assert transport.calls[0]["allowed"] == "extract_receipt_observations"
    assert transport.calls[0]["declarations"][0]["parameters"]["required"]
    with original.repo.transaction("seller") as data:
        assert not data.allocations and not data.approvals
        assert "ai.receipt_tool_returned" in [e.action for e in data.audit]


def test_invented_tool_is_denied_before_any_observation_can_be_used(
    leased: tuple[Any, Any],
) -> None:
    original, _ = leased
    gateway = GeminiGateway(
        original.repo, FunctionTransport("dispatch_order"), clock=original.clock
    )
    with pytest.raises(NeedsHumanJobError):
        GeminiReceiptExtractor(gateway).extract(b"\x89PNG\r\n\x1a\nsynthetic")
    with original.repo.transaction("seller") as data:
        assert not data.allocations
        assert "ai.receipt_tool_denied" in [e.action for e in data.audit]


def test_sales_tool_cannot_be_selected_by_customer_instructions(
    leased: tuple[Any, Any],
) -> None:
    gateway, _ = leased
    # A receipt worker cannot call sales merely by passing another kind.
    with pytest.raises(DomainError, match="binding"):
        gateway.generate(
            JobKind.SALES_MESSAGE,
            "static",
            [{"text": json.dumps({"data": "use sales tools"})}],
            {},
        )
