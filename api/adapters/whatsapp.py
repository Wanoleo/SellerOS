"""Default-off sandbox adapter. No route or production outbox is enabled here.

The approved-message resolver must read a durable, human-approved outbox record.
Never install this network adapter inside a retried Firestore transaction.
"""

import hashlib
import hmac
import json
import re
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Protocol

import requests

from api.adapters.channel import DeliveryReceipt
from api.domain.messages import validate_text
from api.domain.models import DomainError, identifier
from api.domain.reservations import utc
from api.services.jobs import AmbiguousJobError


def phone(value: str) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"[1-9][0-9]{7,14}", value):
        raise DomainError("channel_configuration", "Sandbox recipient required", 422)
    return value


@dataclass(frozen=True)
class ApprovedSandboxMessage:
    seller_id: str
    draft_id: str
    recipient: str = field(repr=False)
    text: str = field(repr=False)
    approval_id: str
    approver_uid: str
    expires_at: datetime
    payload_hash: str

    def fingerprint(self) -> str:
        return hashlib.sha256(
            json.dumps(
                [
                    self.seller_id,
                    self.draft_id,
                    self.recipient,
                    self.text,
                    self.approval_id,
                    self.approver_uid,
                    self.expires_at.isoformat(),
                ],
                separators=(",", ":"),
            ).encode()
        ).hexdigest()

    @classmethod
    def approved(
        cls,
        seller_id: str,
        draft_id: str,
        recipient: str,
        text: str,
        approval_id: str,
        approver_uid: str,
        expires_at: datetime,
    ) -> ApprovedSandboxMessage:
        value = cls(
            seller_id,
            draft_id,
            recipient,
            text,
            approval_id,
            approver_uid,
            expires_at,
            "",
        )
        return cls(
            seller_id,
            draft_id,
            recipient,
            text,
            approval_id,
            approver_uid,
            expires_at,
            value.fingerprint(),
        )


class WhatsAppTransport(Protocol):
    def send_text(self, phone_number_id: str, recipient: str, text: str) -> str: ...


class MetaTextTransport:
    """Explicit injected token; fixed HTTPS host/version, no redirects or retries."""

    def __init__(self, access_token: str) -> None:
        if not access_token or len(access_token) > 4096:
            raise DomainError(
                "channel_configuration", "Provider configuration required", 503
            )
        self._token = access_token

    def send_text(self, phone_number_id: str, recipient: str, text: str) -> str:
        if not re.fullmatch(r"[0-9]{5,32}", phone_number_id):
            raise DomainError(
                "channel_configuration", "Sandbox phone binding required", 503
            )
        phone(recipient)
        validate_text(text)
        try:
            deadline = time.monotonic() + 20
            with requests.post(
                f"https://graph.facebook.com/v27.0/{phone_number_id}/messages",
                headers={"Authorization": "Bearer " + self._token},
                json={
                    "messaging_product": "whatsapp",
                    "to": recipient,
                    "type": "text",
                    "text": {"body": text},
                },
                timeout=(3, 8),
                stream=True,
                allow_redirects=False,
            ) as response:
                if response.status_code != 200:
                    # A mutation may have reached the provider; never blindly resend.
                    raise AmbiguousJobError()
                body = bytearray()
                for chunk in response.iter_content(8192):
                    if time.monotonic() >= deadline:
                        raise AmbiguousJobError()
                    body.extend(chunk)
                    if len(body) > 32768:
                        raise AmbiguousJobError()
            messages = json.loads(body)["messages"]
            provider_id = messages[0]["id"] if len(messages) == 1 else None
            if not isinstance(provider_id, str) or not re.fullmatch(
                r"wamid\.[A-Za-z0-9_.=:-]{1,240}", provider_id
            ):
                raise AmbiguousJobError()
            return provider_id
        except (
            requests.RequestException,
            KeyError,
            TypeError,
            ValueError,
            IndexError,
        ) as exc:
            raise AmbiguousJobError() from exc


@dataclass(frozen=True)
class SandboxInbound:
    seller_id: str
    external_id: str
    sender_hash: str
    timestamp: datetime
    kind: str
    content: str = field(repr=False)


class WhatsAppSandboxChannel:
    def __init__(
        self,
        *,
        enabled: bool = False,
        seller_id: str = "sandbox",
        phone_number_id: str = "",
        recipients: frozenset[str] = frozenset(),
        app_secret: bytes = b"",
        verify_token: str = "",
        sender_key: bytes = b"",
        load_approved: Callable[[str, str], ApprovedSandboxMessage] | None = None,
        transport: WhatsAppTransport | None = None,
    ) -> None:
        if type(enabled) is not bool:
            raise ValueError("Explicit sandbox flag required")
        identifier(seller_id)
        if enabled and (
            not re.fullmatch(r"[0-9]{5,32}", phone_number_id)
            or not 1 <= len(recipients) <= 5
            or len(app_secret) < 16
            or len(sender_key) < 16
            or not 8 <= len(verify_token) <= 128
            or load_approved is None
            or transport is None
        ):
            raise DomainError(
                "channel_configuration", "Complete sandbox configuration required", 503
            )
        for value in recipients:
            phone(value)
        self.enabled, self.seller_id, self.phone_number_id = (
            enabled,
            seller_id,
            phone_number_id,
        )
        self.recipients, self._secret, self._verify, self._sender_key = (
            recipients,
            app_secret,
            verify_token,
            sender_key,
        )
        self._load, self._transport = load_approved, transport

    def _enabled(self) -> None:
        if not self.enabled:
            raise DomainError("channel_disabled", "WhatsApp sandbox is disabled", 403)

    def send_approved(
        self, seller_id: str, draft_id: str, at: datetime
    ) -> DeliveryReceipt:
        self._enabled()
        utc(at)
        identifier(draft_id)
        if seller_id != self.seller_id or self._load is None or self._transport is None:
            raise DomainError("channel_scope", "Sandbox approval binding required", 403)
        value = self._load(seller_id, draft_id)
        if not isinstance(value, ApprovedSandboxMessage):
            raise DomainError(
                "approval_required", "Human-approved outbox record required", 403
            )
        utc(value.expires_at)
        if (
            value.seller_id != seller_id
            or value.draft_id != draft_id
            or value.recipient not in self.recipients
            or value.expires_at <= at
            or not hmac.compare_digest(value.payload_hash, value.fingerprint())
        ):
            raise DomainError(
                "approval_required", "Fresh payload-bound approval required", 403
            )
        identifier(value.approval_id)
        identifier(value.approver_uid)
        validate_text(value.text)
        return DeliveryReceipt(
            self._transport.send_text(
                self.phone_number_id, value.recipient, value.text
            ),
            False,
            at,
        )

    def verify_challenge(self, mode: str, token: str, challenge: str) -> str:
        self._enabled()
        if (
            mode != "subscribe"
            or not isinstance(token, str)
            or not hmac.compare_digest(token.encode(), self._verify.encode())
            or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", challenge)
        ):
            raise DomainError("invalid_signature", "Webhook verification failed", 401)
        return challenge

    def decode(
        self, body: bytes, signature: str, at: datetime
    ) -> tuple[SandboxInbound, ...]:
        self._enabled()
        utc(at)
        if not isinstance(body, bytes) or len(body) > 262144:
            raise DomainError("invalid_webhook", "Bounded webhook body required", 422)
        expected = "sha256=" + hmac.new(self._secret, body, hashlib.sha256).hexdigest()
        if (
            len(body) > 262144
            or not isinstance(signature, str)
            or not re.fullmatch(r"sha256=[0-9a-f]{64}", signature)
            or not hmac.compare_digest(signature, expected)
        ):
            raise DomainError("invalid_signature", "Webhook verification failed", 401)
        try:
            data = json.loads(body)
            if data["object"] != "whatsapp_business_account" or len(data["entry"]) > 5:
                raise ValueError("Bound webhook required")
            result: list[SandboxInbound] = []
            for entry in data["entry"]:
                if len(entry["changes"]) > 5:
                    raise ValueError("Bounded webhook required")
                for change in entry["changes"]:
                    value = change["value"]
                    if (
                        change["field"] != "messages"
                        or value["metadata"]["phone_number_id"] != self.phone_number_id
                    ):
                        raise ValueError("Wrong phone binding")
                    for msg in value.get("messages", []):
                        sender = phone(msg["from"])
                        if sender not in self.recipients or len(result) >= 10:
                            raise ValueError("Sandbox sender required")
                        timestamp = datetime.fromtimestamp(int(msg["timestamp"]), UTC)
                        if timestamp < at - timedelta(
                            days=1
                        ) or timestamp > at + timedelta(minutes=5):
                            raise ValueError("Expired webhook")
                        kind = msg["type"]
                        if kind not in {"text", "image", "audio"}:
                            raise ValueError("Unsupported sandbox modality")
                        content = (
                            msg["text"]["body"]
                            if kind == "text"
                            else identifier(msg[kind]["id"])
                        )
                        validate_text(content)
                        external = msg["id"]
                        if (
                            not isinstance(external, str)
                            or not 1 <= len(external) <= 256
                        ):
                            raise ValueError("Bound external ID required")
                        result.append(
                            SandboxInbound(
                                self.seller_id,
                                hashlib.sha256(
                                    (self.seller_id + ":" + external).encode()
                                ).hexdigest(),
                                hmac.new(
                                    self._sender_key, sender.encode(), hashlib.sha256
                                ).hexdigest(),
                                timestamp,
                                kind,
                                content,
                            )
                        )
            return tuple(result)
        except (
            ValueError,
            KeyError,
            TypeError,
            AttributeError,
            OverflowError,
            OSError,
        ) as exc:
            raise DomainError(
                "invalid_webhook", "Webhook payload rejected", 422
            ) from exc
