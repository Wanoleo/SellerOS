"""Encrypted, requester-bound read-only AI work. No business action payloads."""

from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from api.domain.models import DomainError, identifier, integer
from api.domain.reservations import utc

type AdvisoryTask = Literal["merchant_text", "receipt_text", "copilot", "restock"]


@dataclass(frozen=True)
class AdvisoryRequest:
    id: str
    requester_uid: str
    task: AdvisoryTask
    input_sealed: str
    ts: datetime
    version: int = 1
    output_sealed: str | None = None

    def __post_init__(self) -> None:
        identifier(self.id)
        identifier(self.requester_uid)
        integer(self.version, minimum=1)
        utc(self.ts)
        if self.task not in {
            "merchant_text",
            "receipt_text",
            "copilot",
            "restock",
        } or self.version not in {1, 2}:
            raise DomainError(
                "invalid_advisory", "Known bounded advisory required", 422
            )
        if (self.version == 2) != (self.output_sealed is not None):
            raise DomainError(
                "invalid_advisory", "Advisory completion must be atomic", 422
            )
        for ciphertext in (self.input_sealed, self.output_sealed):
            if ciphertext is not None and (
                not isinstance(ciphertext, str) or not 1 <= len(ciphertext) <= 32000
            ):
                raise DomainError(
                    "invalid_advisory", "Bounded encrypted advisory required", 422
                )


def check_advisory_update(old: AdvisoryRequest | None, new: AdvisoryRequest) -> None:
    if old is None:
        valid = new.version == 1
    else:
        valid = (
            old.version == 1
            and new.version == 2
            and (old.id, old.requester_uid, old.task, old.input_sealed, old.ts)
            == (new.id, new.requester_uid, new.task, new.input_sealed, new.ts)
        )
    if not valid:
        raise DomainError(
            "immutable_advisory", "Advisory request cannot be changed", 409
        )
