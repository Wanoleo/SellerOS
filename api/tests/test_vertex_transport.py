"""Production provider composition and transport tested entirely offline."""

import json
from unittest.mock import MagicMock, patch

import pytest

from api.llm.gateway import VertexTransport
from api.services.jobs import NeedsHumanJobError, RetryableJobError


@pytest.mark.parametrize("status", [408, 429, 500, 502, 503, 504])
def test_transient_status_is_retryable_without_returning_private_body(
    status: int,
) -> None:
    session = MagicMock()
    response = session.request.return_value.__enter__.return_value
    response.status_code = status
    with patch("api.llm.gateway.AuthorizedSession", return_value=session):
        transport = VertexTransport(
            "synthetic-project", MagicMock(), model="gemini-3.5-flash-lite"
        )
    with pytest.raises(RetryableJobError):
        transport.generate("static", [], {})
    response.iter_content.assert_not_called()
    session.request.assert_called_once()


def test_fixed_schema_no_tools_and_bounded_request() -> None:
    session = MagicMock()
    response = session.request.return_value.__enter__.return_value
    response.status_code = 200
    response.iter_content.return_value = [
        json.dumps(
            {
                "candidates": [
                    {"finishReason": "STOP", "content": {"parts": [{"text": "{}"}]}}
                ]
            }
        ).encode()
    ]
    with patch("api.llm.gateway.AuthorizedSession", return_value=session):
        transport = VertexTransport(
            "synthetic-project", MagicMock(), model="gemini-3.5-flash-lite"
        )
    assert (
        transport.generate("static", [{"text": "untrusted"}], {"type": "OBJECT"})
        == b"{}"
    )
    sent = session.request.call_args.kwargs
    assert sent["json"]["systemInstruction"]["parts"] == [{"text": "static"}]
    assert "tools" not in sent["json"]
    assert sent["json"]["generationConfig"]["maxOutputTokens"] == 1024
    assert sent["allow_redirects"] is False
    assert sent["max_allowed_time"] == 18


@pytest.mark.parametrize(
    "parts",
    [
        [{"functionCall": {"name": "approve_dispatch"}}],
        [{"text": "{}", "thought": True}],
        [{"text": "{}", "thoughtSignature": 123}],
        [{"text": "{}", "functionCall": {"name": "approve_dispatch"}}],
    ],
)
def test_tools_and_hidden_thoughts_are_not_executed_or_parsed(
    parts: list[dict[str, object]],
) -> None:
    session = MagicMock()
    response = session.request.return_value.__enter__.return_value
    response.status_code = 200
    response.iter_content.return_value = [
        json.dumps(
            {"candidates": [{"finishReason": "STOP", "content": {"parts": parts}}]}
        ).encode()
    ]
    with patch("api.llm.gateway.AuthorizedSession", return_value=session):
        transport = VertexTransport(
            "synthetic-project", MagicMock(), model="gemini-3.5-flash-lite"
        )
    with pytest.raises(NeedsHumanJobError):
        transport.generate("static", [], {})


@pytest.mark.parametrize(
    "metadata",
    [
        {"thoughtSignature": "opaque"},
        {"thought": False},
        {"thought": False, "thoughtSignature": "opaque"},
    ],
)
def test_text_with_provider_metadata_is_accepted(metadata: dict[str, object]) -> None:
    session = MagicMock()
    response = session.request.return_value.__enter__.return_value
    response.status_code = 200
    response.iter_content.return_value = [
        json.dumps(
            {
                "candidates": [
                    {
                        "finishReason": "STOP",
                        "content": {"parts": [{"text": "{}", **metadata}]},
                    }
                ]
            }
        ).encode()
    ]
    with patch("api.llm.gateway.AuthorizedSession", return_value=session):
        transport = VertexTransport(
            "synthetic-project", MagicMock(), model="gemini-3.5-flash-lite"
        )
    assert transport.generate("static", [], {}) == b"{}"


def test_production_worker_requires_explicit_identity_before_cloud_discovery() -> None:
    from api.worker import main

    with patch("api.production.create_production_app") as create:
        with pytest.raises(SystemExit):
            main(["--environment", "production"])
        create.assert_not_called()


def test_ai_registration_is_opt_in_and_resources_close() -> None:
    from api.domain.jobs import JobKind
    from api.production import create_production_app
    from api.settings import Settings

    for enabled in (False, True):
        config = Settings(
            app_env="production",
            firebase_project_id="synthetic-project",
            llm_mode="live",
            ai_enabled=enabled,
            chat_simulator_enabled=True,
            chat_simulator_seller_id="demo-seller",
            allowed_origins=["https://seller.example"],
        )
        with (
            patch("api.production.Settings", return_value=config),
            patch.dict(
                "os.environ",
                {
                    "EVIDENCE_BUCKET": "synthetic-bucket",
                    "REFERENCE_HMAC_KEY_HEX": "a" * 64,
                    "CUSTOMER_DATA_KEY": "synthetic",
                },
            ),
            patch("api.production.CustomerVault"),
            patch("api.production.require_cloud"),
            patch(
                "api.production.google.auth.default", return_value=(MagicMock(), None)
            ),
            patch("api.production.firestore.Client") as client,
            patch("api.production.firebase_admin.initialize_app"),
            patch("api.production.firebase_admin.delete_app"),
            patch("api.production.CloudEvidenceStorage"),
            patch("api.production.VertexTransport") as transport,
        ):
            app = create_production_app()
            assert (JobKind.EXTRACT_RECEIPT in app.state.jobs.handlers) is enabled
            assert (JobKind.TRANSCRIBE_VOICE in app.state.jobs.handlers) is enabled
            assert (JobKind.SALES_MESSAGE in app.state.jobs.handlers) is enabled
            assert not app.state.commerce.demo_enabled
            assert JobKind.INVESTIGATE_CLAIM in app.state.jobs.handlers
            app.state.close_resources()
            app.state.close_resources()
            client.return_value.close.assert_called_once()
            if enabled:
                transport.return_value.close.assert_called_once()
            else:
                transport.assert_not_called()
