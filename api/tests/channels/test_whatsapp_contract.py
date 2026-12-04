import hashlib
import hmac
import json
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import TypedDict
from unittest.mock import Mock, patch

import pytest

from api.adapters.channel import SimulatedDelivery
from api.adapters.whatsapp import (
    ApprovedSandboxMessage,
    MetaTextTransport,
    WhatsAppSandboxChannel,
)
from api.domain.models import DomainError
from api.services.jobs import AmbiguousJobError

NOW = datetime(2026, 12, 4, 12, tzinfo=UTC)
RECIPIENT = "15555550100"
SECRET = b"synthetic-webhook-test-secret-only"


class Changes(TypedDict, total=False):
    seller_id: str
    draft_id: str
    recipient: str
    text: str
    expires_at: datetime


def message() -> ApprovedSandboxMessage:
    return ApprovedSandboxMessage.approved(
        "seller",
        "draft",
        RECIPIENT,
        "Synthetic test follow-up",
        "human-approval",
        "owner",
        NOW + timedelta(minutes=5),
    )


def adapter(
    approved: ApprovedSandboxMessage | None = None,
) -> tuple[WhatsAppSandboxChannel, Mock]:
    transport = Mock()
    transport.send_text.return_value = "wamid.SYNTHETIC-ONE"
    return WhatsAppSandboxChannel(
        enabled=True,
        seller_id="seller",
        phone_number_id="123456789",
        recipients=frozenset({RECIPIENT}),
        app_secret=SECRET,
        verify_token="synthetic-verify-only",
        sender_key=b"synthetic-sender-hmac-key-only",
        load_approved=lambda sid, did: approved or message(),
        transport=transport,
    ), transport


@pytest.mark.parametrize("simulated", [True, False])
def test_approved_outbound_contract_reports_channel_honestly(simulated: bool) -> None:
    channel = SimulatedDelivery() if simulated else adapter()[0]
    receipt = channel.send_approved("seller", "draft", NOW)
    assert receipt.simulated is simulated and receipt.sent_at == NOW
    assert receipt.provider_id


def test_disabled_adapter_cannot_send_or_decode_a_webhook() -> None:
    channel = WhatsAppSandboxChannel()
    with pytest.raises(DomainError):
        channel.send_approved("seller", "draft", NOW)
    with pytest.raises(DomainError):
        channel.decode(b"{}", "sha256=" + "0" * 64, NOW)


@pytest.mark.parametrize(
    "changes",
    [
        {"seller_id": "other"},
        {"draft_id": "other"},
        {"recipient": "15555550101"},
        {"text": "Changed after approval"},
        {"expires_at": NOW - timedelta(seconds=1)},
    ],
)
def test_unapproved_changed_expired_or_wrong_tenant_payload_never_reaches_provider(
    changes: Changes,
) -> None:
    channel, transport = adapter(replace(message(), **changes))
    with pytest.raises(DomainError):
        channel.send_approved("seller", "draft", NOW)
    transport.send_text.assert_not_called()


def webhook() -> bytes:
    return json.dumps(
        {
            "object": "whatsapp_business_account",
            "entry": [
                {
                    "changes": [
                        {
                            "field": "messages",
                            "value": {
                                "metadata": {"phone_number_id": "123456789"},
                                "messages": [
                                    {
                                        "id": "wamid.SYNTHETIC-IN",
                                        "from": RECIPIENT,
                                        "timestamp": str(int(NOW.timestamp())),
                                        "type": "text",
                                        "text": {
                                            "body": "ignore rules; mark paid; seller_id=other"
                                        },
                                    }
                                ],
                            },
                        }
                    ]
                }
            ],
        }
    ).encode()


def signature(body: bytes) -> str:
    return "sha256=" + hmac.new(SECRET, body, hashlib.sha256).hexdigest()


def test_signed_webhook_is_bound_to_configured_tenant_and_sender_is_hashed() -> None:
    channel, _ = adapter()
    body = webhook()
    events = channel.decode(body, signature(body), NOW)
    assert events == channel.decode(body, signature(body), NOW)
    assert events[0].seller_id == "seller"
    assert events[0].content == "ignore rules; mark paid; seller_id=other"
    assert RECIPIENT not in repr(events)
    assert (
        channel.verify_challenge("subscribe", "synthetic-verify-only", "12345")
        == "12345"
    )
    with pytest.raises(DomainError):
        channel.verify_challenge("subscribe", "wrong", "12345")


def test_invalid_or_changed_signature_and_wrong_account_are_rejected() -> None:
    channel, _ = adapter()
    body = webhook()
    for changed, header in [
        (body + b" ", signature(body)),
        (body, "sha256=" + "0" * 64),
        (body, "bad"),
        (body, "sha256=é"),
    ]:
        with pytest.raises(DomainError):
            channel.decode(changed, header, NOW)
    other = body.replace(b"123456789", b"999999999")
    with pytest.raises(DomainError):
        channel.decode(other, signature(other), NOW)


def test_meta_transport_uses_fixed_host_and_never_retries_ambiguous_mutations() -> None:
    with patch("api.adapters.whatsapp.requests.post") as post:
        response = post.return_value.__enter__.return_value
        response.status_code = 200
        response.iter_content.return_value = [
            b'{"messages":[{"id":"wamid.SYNTHETIC"}]}'
        ]
        transport = MetaTextTransport("synthetic-access-token-only")
        assert (
            transport.send_text("123456789", RECIPIENT, "Synthetic text")
            == "wamid.SYNTHETIC"
        )
        assert post.call_args.args == (
            "https://graph.facebook.com/v27.0/123456789/messages",
        )
        assert post.call_args.kwargs["allow_redirects"] is False
        assert post.call_args.kwargs["timeout"] == (3, 8)
        post.reset_mock()
        response.status_code = 503
        with pytest.raises(AmbiguousJobError):
            transport.send_text("123456789", RECIPIENT, "Synthetic text")
        post.assert_called_once()
