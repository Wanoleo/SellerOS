"""Encrypted customer records; private display values never appear in plain storage."""

from dataclasses import dataclass
from datetime import datetime

from api.domain.models import DomainError, identifier, integer
from api.domain.payments import digest
from api.domain.reservations import utc


@dataclass(frozen=True)
class CustomerProfile:
    id: str
    phone_digest: str | None
    sealed: str
    language: str
    ts: datetime
    version: int = 1

    def __post_init__(self) -> None:
        identifier(self.id)
        if self.phone_digest is not None:
            digest(self.phone_digest)
        if (
            not self.sealed
            or len(self.sealed) > 16000
            or self.language not in {"en", "ur", "roman_ur"}
        ):
            raise DomainError(
                "invalid_customer", "Invalid encrypted customer profile", 422
            )
        integer(self.version, minimum=1)
        utc(self.ts)
