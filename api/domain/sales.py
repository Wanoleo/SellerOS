"""Bounded customer observations and server-owned quote state."""

import re
from datetime import datetime, timedelta
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator


class SalesItem(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    product_id: str = Field(min_length=1, max_length=128)
    quantity: StrictInt = Field(ge=0, le=100)


class SalesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    items: list[SalesItem] = Field(max_length=5)
    payment_mode: Literal["PREPAID", "COD"] | None
    language: Literal["en", "ur", "roman_ur"]
    uncertain: bool
    handoff_reason: Literal["uncertain", "policy", "abuse", "requested"] | None = None
    intent: Literal["order", "product_info", "delivery_info", "catalog"] = "order"
    negotiation: bool = False
    discount_percent: str | None = Field(
        default=None, pattern=r"^\d{1,3}(?:\.\d{1,2})?$", max_length=6
    )


class QuotedItem(SalesItem):
    unit_price_paisa: StrictInt = Field(ge=0, le=9_007_199_254_740_991)
    catalog_price_paisa: StrictInt | None = Field(
        default=None, ge=0, le=9_007_199_254_740_991
    )


class SalesState(BaseModel):
    model_config = ConfigDict(extra="forbid")
    processed_sequence: StrictInt = Field(default=0, ge=0)
    items: list[QuotedItem] = Field(default_factory=list, max_length=5)
    payment_mode: Literal["PREPAID", "COD"] | None = None
    quote_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{12}$")
    expires_at: datetime | None = None
    language: Literal["en", "ur", "roman_ur"] = "en"
    discount_bps: StrictInt = Field(default=0, ge=0, le=10000)
    new_order: bool = False
    contact_draft: str | None = Field(default=None, max_length=4096)
    profile_version: StrictInt | None = Field(default=None, ge=1)
    clarification_count: StrictInt = Field(default=0, ge=0, le=3)

    @model_validator(mode="after")
    def valid_quote(self) -> SalesState:
        if self.quote_id is not None and (
            not self.items
            or any(item.quantity == 0 for item in self.items)
            or self.payment_mode is None
            or self.expires_at is None
        ):
            raise ValueError("Complete quote fields required")
        if self.expires_at is not None and self.expires_at.utcoffset() != timedelta(0):
            raise ValueError("UTC quote expiry required")
        return self


def confirmation_token(text: str) -> str | None:
    match = re.fullmatch(
        r"(?:confirm|tasdeeq|تصدیق) ([a-f0-9]{12})", text.strip().casefold()
    )
    return match[1] if match else None


def rupees(paisa: int) -> str:
    return f"{paisa // 100:,}.{paisa % 100:02d}"
