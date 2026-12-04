"""Advisory receipt identity fields: validated data, never payment authority."""

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator

from api.domain.models import DomainError
from api.services.normalization import phone_e164

ObservationField = Literal[
    "channel",
    "sender_name",
    "sender_phone",
    "receiver_name",
    "receiver_phone",
    "receiver_last4",
]
OBSERVATION_FIELDS: tuple[ObservationField, ...] = (
    "channel",
    "sender_name",
    "sender_phone",
    "receiver_name",
    "receiver_phone",
    "receiver_last4",
)


class ReceiptObservations(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    channel: str | None = Field(default=None, max_length=60)
    sender_name: str | None = Field(default=None, max_length=120)
    sender_phone: str | None = Field(default=None, max_length=40)
    receiver_name: str | None = Field(default=None, max_length=120)
    receiver_phone: str | None = Field(default=None, max_length=40)
    receiver_last4: str | None = Field(default=None, pattern=r"^[0-9]{4}$")
    confidence_bps: dict[ObservationField, StrictInt] = Field(
        default_factory=dict, max_length=6
    )

    @model_validator(mode="after")
    def bounded_identity(self) -> ReceiptObservations:
        for field in OBSERVATION_FIELDS:
            value = getattr(self, field)
            if value is not None and (
                not value.strip() or field not in self.confidence_bps
            ):
                raise ValueError("Observed fields require explicit confidence")
            if (
                field in {"channel", "sender_name", "receiver_name"}
                and value is not None
                and re.search(r"\d(?:[ -]?\d){8,}", value)
            ):
                raise ValueError("Financial identifiers are not names")
        for field in ("sender_phone", "receiver_phone"):
            value = getattr(self, field)
            if value is not None:
                try:
                    setattr(self, field, phone_e164(value))
                except DomainError as exc:
                    raise ValueError("Explicit Pakistan mobile phone required") from exc
        if any(not 0 <= value <= 10000 for value in self.confidence_bps.values()):
            raise ValueError("Confidence outside basis-point range")
        return self

    def needs_review(self) -> bool:
        return any(
            getattr(self, field) is not None and self.confidence_bps[field] < 9000
            for field in OBSERVATION_FIELDS
        )
