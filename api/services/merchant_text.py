"""Conservative merchant-message preview. Never imports or verifies anything."""

import re
from dataclasses import dataclass

from api.domain.messages import validate_text
from api.domain.models import DomainError
from api.services.statement_csv import (
    digits,
    normalize_reference,
    parse_amount,
    parse_time,
)


@dataclass(frozen=True)
class MerchantTextPreview:
    reference: str | None
    amount_paisa: int | None
    timestamp: str | None
    sender_last4: str | None
    warnings: tuple[str, ...]
    confirmed: bool = False
    mode: str = "deterministic_preview"


def preview_merchant_text(text: str) -> MerchantTextPreview:
    validate_text(text)
    text = digits(text)
    warnings: list[str] = []
    references = re.findall(
        r"\b(?:reference|ref|txn(?:\s*id)?|transaction\s*(?:id|reference))\s*[:#=]?\s*([A-Za-z0-9][A-Za-z0-9-]{0,63})\b",
        text,
        re.IGNORECASE,
    )
    refs = {normalize_reference(ref): ref for ref in references}
    reference = next(iter(refs.values())) if len(refs) == 1 else None
    if reference is None:
        warnings.append("ambiguous_reference" if refs else "reference_required")
    tokens = re.findall(r"\b(?:PKR|Rs\.?)\s*([0-9][0-9,.]*)", text, re.IGNORECASE)
    amounts: set[int] = set()
    for token in tokens:
        try:
            amounts.add(parse_amount(token.rstrip(".,")))
        except DomainError:
            warnings.append("invalid_amount")
    credit = bool(
        re.search(r"\b(?:received|credited|credit)\b|موصول|جمع", text, re.IGNORECASE)
    )
    debit = bool(
        re.search(r"\b(?:debited|debit|sent|withdrawn)\b|نکلوائے", text, re.IGNORECASE)
    )
    amount = (
        next(iter(amounts))
        if len(amounts) == 1
        and credit
        and not debit
        and "invalid_amount" not in warnings
        else None
    )
    if not credit or debit:
        warnings.append("not_confirmed_credit")
    if len(amounts) != 1:
        warnings.append("ambiguous_amount" if amounts else "amount_required")
    timestamps = re.findall(
        r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})", text
    )
    times: set[str] = set()
    for token in timestamps:
        try:
            times.add(parse_time(token).isoformat())
        except DomainError:
            pass
    timestamp = next(iter(times)) if len(times) == 1 else None
    if timestamp is None:
        warnings.append("ambiguous_timestamp" if times else "timestamp_required")
    senders = set(
        re.findall(r"\b(?:sender\s*)?last\s*4\s*[:=]?\s*(\d{4})\b", text, re.IGNORECASE)
    )
    sender = next(iter(senders)) if len(senders) == 1 else None
    if len(senders) > 1:
        warnings.append("ambiguous_sender")
    return MerchantTextPreview(
        reference, amount, timestamp, sender, tuple(dict.fromkeys(warnings))
    )
