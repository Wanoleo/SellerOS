"""Read-only preparation of legacy reply encryption; no repository or write API.

Inputs must come from one authorized, complete tenant-scoped snapshot. A human
reviewer must arrange backup, freshness checks, audit and isolated restore tests
before implementing any writer. Calling this module never migrates stored data.
"""

import json
from dataclasses import dataclass, field, replace
from hashlib import sha256

from api.domain.messages import Conversation, ConversationReply
from api.domain.models import DomainError, identifier
from api.security.sealed_text import SealedTextVault

TOMBSTONE = "Expired conversation content"
ENCRYPTED = "Encrypted seller reply"


@dataclass(frozen=True)
class ConversationSnapshot:
    seller_id: str
    record_id: str
    conversation: Conversation = field(repr=False)
    replay: bool = False

    def __post_init__(self) -> None:
        identifier(self.seller_id)
        identifier(self.record_id)
        if (
            not isinstance(self.conversation, Conversation)
            or type(self.replay) is not bool
        ):
            raise DomainError("migration_scope", "Typed scoped snapshots required", 422)
        if not self.replay and self.record_id != self.conversation.id:
            raise DomainError(
                "migration_scope", "Live conversation binding differs", 422
            )


@dataclass(frozen=True)
class ReplyEncryptionPlan:
    seller_id: str
    conversation_id: str
    legacy_replies: int
    replacements: tuple[ConversationSnapshot, ...] = field(repr=False)
    read_only: bool = True


def _read_reply(
    sid: str, cid: str, reply: ConversationReply, vault: SealedTextVault
) -> ConversationReply:
    if reply.private_text_sealed is None:
        return reply
    bound = sha256(json.dumps([cid, reply.id]).encode()).hexdigest()
    return replace(
        reply,
        text=vault.open(sid, bound, "seller-reply", reply.private_text_sealed),
        private_text_sealed=None,
    )


def prepare_reply_encryption(
    seller_id: str,
    snapshots: tuple[ConversationSnapshot, ...],
    vault: SealedTextVault,
) -> ReplyEncryptionPlan:
    """Prepare at most one live history plus 100 replays; never apply replacements.

    Completeness of the supplied snapshot cannot be established by this pure
    helper. The eventual reviewed reader must fail if the replay query overflows.
    Replay digests/versions/timestamps are outside this transformation and must
    remain unchanged. Mixed, mismatched and pre-retention snapshots fail closed.
    """
    identifier(seller_id)
    if not isinstance(snapshots, tuple) or not 1 <= len(snapshots) <= 101:
        raise DomainError("migration_limit", "One bounded snapshot batch required", 422)
    if any(
        not isinstance(item, ConversationSnapshot) or item.seller_id != seller_id
        for item in snapshots
    ):
        raise DomainError("migration_scope", "Snapshot tenant binding differs", 422)
    identities = {(item.replay, item.record_id) for item in snapshots}
    live = [item for item in snapshots if not item.replay]
    if len(identities) != len(snapshots) or len(live) != 1:
        raise DomainError(
            "migration_scope", "One live history and unique records required", 422
        )
    current = live[0].conversation
    normalized = tuple(
        _read_reply(seller_id, current.id, reply, vault) for reply in current.replies
    )
    # Validate the entire batch before producing any encrypted replacement.
    for item in snapshots:
        history = item.conversation
        if (
            (history.id, history.customer_id, history.ts)
            != (current.id, current.customer_id, current.ts)
            or history.version > current.version
            or len(history.replies) > len(normalized)
        ):
            raise DomainError(
                "migration_review", "History binding requires review", 503
            )
        plain = tuple(
            _read_reply(seller_id, history.id, reply, vault)
            for reply in history.replies
        )
        if plain != normalized[: len(plain)]:
            raise DomainError(
                "migration_review", "Historical content requires review", 503
            )
        if (history.replies and history.sales_reply != history.replies[-1].text) or (
            not history.replies and history.sales_reply not in {None, TOMBSTONE}
        ):
            raise DomainError(
                "migration_review", "Latest response binding requires review", 503
            )

    replacements = []
    legacy = 0
    for item in snapshots:
        replies = []
        changed = False
        for reply in item.conversation.replies:
            if (
                reply.source == "human"
                and reply.private_text_sealed is None
                and reply.text != TOMBSTONE
            ):
                bound = sha256(json.dumps([current.id, reply.id]).encode()).hexdigest()
                reply = replace(
                    reply,
                    text=ENCRYPTED,
                    private_text_sealed=vault.seal(
                        seller_id, bound, "seller-reply", reply.text
                    ),
                )
                changed = True
                legacy += 1
            replies.append(reply)
        if changed:
            candidate = replace(
                item.conversation,
                replies=tuple(replies),
                sales_reply=replies[-1].text,
            )
            replacements.append(replace(item, conversation=candidate))
    return ReplyEncryptionPlan(seller_id, current.id, legacy, tuple(replacements))
