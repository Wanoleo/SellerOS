import json
from unittest.mock import MagicMock

import pytest

from api.llm.gateway import VertexTransport
from api.services.jobs import NeedsHumanJobError, RetryableJobError


def transport(envelope: object, status: int = 200) -> VertexTransport:
    result = VertexTransport.__new__(VertexTransport)
    result.url = "https://aiplatform.googleapis.com/fixed-test-model"
    result.session = MagicMock()
    response = result.session.request.return_value.__enter__.return_value
    response.status_code = status
    response.iter_content.return_value = [json.dumps(envelope).encode()]
    return result


def test_vertex_function_wire_uses_fixed_declaration_and_preserves_model_signature() -> (
    None
):
    content = {
        "role": "model",
        "parts": [
            {
                "functionCall": {
                    "name": "read_business_report",
                    "args": {"report": "revenue"},
                },
                "thoughtSignature": "opaque",
            }
        ],
    }
    api = transport({"candidates": [{"finishReason": "STOP", "content": content}]})
    assert (
        api.function_turn(
            "static", [], [{"name": "read_business_report"}], "read_business_report"
        )
        == content
    )
    assert isinstance(api.session, MagicMock)
    request = api.session.request.call_args
    assert request.args == ("POST", api.url)
    assert request.kwargs["allow_redirects"] is False
    payload = request.kwargs["json"]
    assert payload["toolConfig"]["functionCallingConfig"] == {
        "mode": "ANY",
        "allowedFunctionNames": ["read_business_report"],
    }
    assert payload["generationConfig"]["maxOutputTokens"] == 256
    assert "responseSchema" not in payload["generationConfig"]


@pytest.mark.parametrize(
    "envelope",
    [
        {},
        {"candidates": []},
        {"candidates": [{"finishReason": "MAX_TOKENS", "content": {}}]},
        {"candidates": [{"finishReason": "STOP", "content": []}]},
    ],
)
def test_malformed_or_incomplete_function_response_needs_human(
    envelope: object,
) -> None:
    with pytest.raises(NeedsHumanJobError):
        transport(envelope).function_turn("static", [], [], "read_business_report")


def test_provider_outage_is_transient_and_oversized_response_is_not_accepted() -> None:
    with pytest.raises(RetryableJobError):
        transport({}, status=503).function_turn(
            "static", [], [], "read_business_report"
        )
    with pytest.raises(NeedsHumanJobError):
        transport({"large": "x" * 32768}).function_turn(
            "static", [], [], "read_business_report"
        )
