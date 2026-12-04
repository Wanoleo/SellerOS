import re
from dataclasses import dataclass, replace
from datetime import datetime, timedelta

from api.domain.models import DomainError, identifier, integer


def validate_text(text: str) -> None:
    if not isinstance(text, str) or not text.strip() or len(text) > 4000:
        raise DomainError("invalid_text", "Text must contain 1 to 4000 characters", 422)
    try:
        if len(text.encode("utf-8")) > 16000:
            raise ValueError("Text byte limit")
    except (UnicodeError, ValueError) as exc:
        raise DomainError(
            "invalid_text", "Valid bounded UTF-8 text required", 422
        ) from exc


@dataclass(frozen=True)
class ConversationReply:
    id: str
    text: str
    source: str
    ts: datetime
    source_message_id: str
    order_id: str | None = None
    private_text_sealed: str | None = None

    def __post_init__(self) -> None:
        identifier(self.id)
        identifier(self.source_message_id)
        validate_text(self.text)
        if self.private_text_sealed is not None and (
            self.source != "human"
            or self.text != "Encrypted seller reply"
            or not isinstance(self.private_text_sealed, str)
            or not 1 <= len(self.private_text_sealed) <= 32000
        ):
            raise DomainError(
                "invalid_reply", "Bound encrypted seller reply required", 422
            )
        if self.order_id is not None:
            identifier(self.order_id)
        if self.source not in {"agent", "human"}:
            raise DomainError("invalid_reply", "Known reply source required", 422)
        if not isinstance(self.ts, datetime) or self.ts.utcoffset() != timedelta(0):
            raise DomainError("invalid_time", "UTC timestamp required", 422)


@dataclass(frozen=True)
class Conversation:
    id: str
    customer_id: str
    ts: datetime
    channel: str = "simulator"
    simulated: bool = True
    version: int = 1
    sales_state: str | None = None
    sales_reply: str | None = None
    sales_order_id: str | None = None
    human_takeover: bool = False
    replies: tuple[ConversationReply, ...] = ()
    handoff_reason: str | None = None

    def __post_init__(self) -> None:
        identifier(self.id)
        identifier(self.customer_id)
        integer(self.version, minimum=1)
        if self.handoff_reason is not None and (
            not self.human_takeover
            or self.handoff_reason
            not in {"uncertain", "policy", "abuse", "requested", "seller"}
        ):
            raise DomainError(
                "invalid_conversation", "Known takeover reason required", 422
            )
        if type(self.human_takeover) is not bool or not isinstance(self.replies, tuple):
            raise DomainError(
                "invalid_conversation", "Strict takeover and history required", 422
            )
        if len(self.replies) > 100 or any(
            not isinstance(r, ConversationReply) for r in self.replies
        ):
            raise DomainError(
                "history_limit", "Conversation reply history needs archiving", 409
            )
        if (
            len({r.id for r in self.replies}) != len(self.replies)
            or sum(
                len((r.private_text_sealed or r.text).encode("utf-8"))
                for r in self.replies
            )
            > 100_000
        ):
            raise DomainError(
                "history_limit", "Unique bounded reply history required", 409
            )
        if self.sales_state is not None and (
            not isinstance(self.sales_state, str) or len(self.sales_state) > 8000
        ):
            raise DomainError(
                "invalid_sales_state", "Bounded sales state required", 422
            )
        if self.sales_reply is not None:
            validate_text(self.sales_reply)
        if self.sales_order_id is not None:
            identifier(self.sales_order_id)
        if self.channel != "simulator" or self.simulated is not True:
            raise DomainError(
                "invalid_channel",
                "Only labeled simulated conversations are supported",
                422,
            )
        if not isinstance(self.ts, datetime) or self.ts.utcoffset() != timedelta(0):
            raise DomainError("invalid_time", "UTC timestamp required", 422)


@dataclass(frozen=True)
class Message:
    id: str
    conversation_id: str
    client_message_id: str
    text: str
    ts: datetime
    sequence: int
    run_id: str
    role: str = "customer"
    type: str = "text"
    version: int = 1
    evidence_id: str | None = None
    order_id: str | None = None
    order_version: int | None = None
    voice_id: str | None = None
    private_text_sealed: str | None = None
    confirmed_quote: str | None = None

    def __post_init__(self) -> None:
        for value in (
            self.id,
            self.conversation_id,
            self.client_message_id,
            self.run_id,
        ):
            identifier(value)
        validate_text(self.text)
        if self.confirmed_quote is not None and (
            self.type != "text"
            or not isinstance(self.confirmed_quote, str)
            or re.fullmatch(r"[a-f0-9]{12}", self.confirmed_quote) is None
        ):
            raise DomainError(
                "invalid_message", "Validated quote observation required", 422
            )
        if self.private_text_sealed is not None and (
            self.type != "text"
            or not isinstance(self.private_text_sealed, str)
            or not 1 <= len(self.private_text_sealed) <= 32000
        ):
            raise DomainError("invalid_message", "Bound encrypted text required", 422)
        integer(self.sequence, minimum=1)
        if (
            self.version != 1
            or type(self.version) is not int
            or self.role != "customer"
            or self.type not in {"text", "image", "voice", "product_photo"}
        ):
            raise DomainError(
                "invalid_message", "Immutable customer text message required", 422
            )
        if self.type == "image":
            if (
                self.evidence_id is None
                or self.order_id is None
                or self.order_version is None
                or self.text != "Receipt image"
            ):
                raise DomainError(
                    "invalid_message", "Bound receipt message required", 422
                )
            identifier(self.evidence_id)
            identifier(self.order_id)
            integer(self.order_version, minimum=1)
        elif self.type == "product_photo":
            if (
                self.evidence_id is None
                or self.order_id is not None
                or self.order_version is not None
                or self.text != "Product photo"
            ):
                raise DomainError(
                    "invalid_message", "Unbound product photo required", 422
                )
            identifier(self.evidence_id)
        elif any(
            value is not None
            for value in (self.evidence_id, self.order_id, self.order_version)
        ):
            raise DomainError(
                "invalid_message", "Text cannot carry receipt bindings", 422
            )
        if self.type == "voice":
            if self.voice_id is None or self.text != "Voice note":
                raise DomainError("invalid_message", "Bound voice note required", 422)
            identifier(self.voice_id)
        elif self.voice_id is not None:
            raise DomainError(
                "invalid_message", "Only voice messages can carry audio", 422
            )
        if not isinstance(self.ts, datetime) or self.ts.utcoffset() != timedelta(0):
            raise DomainError("invalid_time", "UTC timestamp required", 422)


@dataclass(frozen=True)
class MessageRef:
    id: str
    conversation_id: str

    def __post_init__(self) -> None:
        identifier(self.id)
        identifier(self.conversation_id)


def check_conversation_update(old: Conversation | None, new: Conversation) -> None:
    if old is None:
        valid = new.version == 1
    else:
        valid = (
            new.version == old.version + 1
            and new.id == old.id
            and new.customer_id == old.customer_id
            and new.ts == old.ts
            and new.channel == old.channel
            and new.simulated == old.simulated
            and len(old.replies) <= len(new.replies) <= len(old.replies) + 1
            and new.replies[: len(old.replies)] == old.replies
        )
    if not valid:
        raise DomainError("invalid_conversation", "Invalid conversation update", 409)


def retire_conversation_text(
    conversation: Conversation, before: datetime, *, advance_version: bool = True
) -> Conversation:
    """Privacy-only tombstone; normal conversation updates remain append-only."""
    if before.utcoffset() != timedelta(0):
        raise DomainError("invalid_time", "UTC retention cutoff required", 422)
    if conversation.ts > before or any(
        reply.ts > before for reply in conversation.replies
    ):
        return conversation
    marker = "Expired conversation content"
    replies = tuple(
        replace(reply, text=marker, private_text_sealed=None)
        for reply in conversation.replies
    )
    latest = marker if conversation.sales_reply is not None else None
    if (
        replies == conversation.replies
        and conversation.sales_state is None
        and latest == conversation.sales_reply
    ):
        return conversation
    return replace(
        conversation,
        replies=replies,
        sales_reply=latest,
        sales_state=None,
        version=conversation.version + int(advance_version),
    )
