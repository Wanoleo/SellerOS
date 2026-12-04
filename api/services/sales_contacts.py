"""Explicit contact labels are parsed locally, never sent to a shopping model."""

import re
from dataclasses import dataclass

from api.domain.models import DomainError
from api.services.normalization import phone_e164

LABELS = {
    "name": "name",
    "naam": "name",
    "نام": "name",
    "phone": "phone",
    "mobile": "phone",
    "فون": "phone",
    "موبائل": "phone",
    "address": "address",
    "pata": "address",
    "پتہ": "address",
}


@dataclass(frozen=True)
class ContactTurn:
    fields: dict[str, str]
    shopping_text: str


def contact_turn(text: str) -> ContactTurn:
    fields: dict[str, str] = {}
    shopping = []
    for line in text.splitlines():
        match = re.fullmatch(r"\s*([^:：]{1,20})\s*[:：]\s*(.*?)\s*", line)
        label = LABELS.get(match[1].strip().casefold()) if match else None
        if match is None or label is None:
            shopping.append(line)
            continue
        value = match[2].strip()
        if (
            label in fields
            or not value
            or len(value)
            > (120 if label == "name" else 500 if label == "address" else 40)
        ):
            raise DomainError(
                "invalid_contact",
                "Use each contact label once with a bounded value",
                422,
            )
        if label == "phone":
            value = phone_e164(value)
        elif re.search(r"\d(?:[ -]?\d){8,}", value):
            raise DomainError(
                "invalid_contact",
                "Do not put financial identifiers in contact text",
                422,
            )
        fields[label] = value
    return ContactTurn(fields, "\n".join(shopping).strip())
