"""Tenant-bound channel contracts and a network-free simulated delivery receipt."""

from dataclasses import dataclass
from datetime import datetime
from hashlib import sha256
from typing import Protocol

from api.domain.jobs import Job
from api.domain.models import Actor, identifier
from api.domain.reservations import utc


class InboundChannel(Protocol):
    """Authenticated adapters bind tenant and conversation before admitting input."""

    def ingest_text(
        self, actor: Actor, key: str, cid: str, client_message_id: str, text: str
    ) -> Job: ...
    def ingest_voice(
        self, actor: Actor, key: str, cid: str, client_message_id: str, vid: str
    ) -> Job: ...


@dataclass(frozen=True)
class DeliveryReceipt:
    provider_id: str
    simulated: bool
    sent_at: datetime


class ApprovedOutboundChannel(Protocol):
    """Called only after approval/evidence checks; message content is not an instruction."""

    def send_approved(
        self, seller_id: str, draft_id: str, at: datetime
    ) -> DeliveryReceipt: ...


class SimulatedDelivery:
    """Pure receipt: no account, recipient or actual message delivery is involved."""

    def send_approved(
        self, seller_id: str, draft_id: str, at: datetime
    ) -> DeliveryReceipt:
        identifier(seller_id)
        identifier(draft_id)
        utc(at)
        return DeliveryReceipt(
            "SIM-"
            + sha256(f"message:{seller_id}:{draft_id}".encode()).hexdigest()[:20],
            True,
            at,
        )
