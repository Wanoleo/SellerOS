"""Bounded deterministic merchant CSV parsing; never sends statements to an LLM."""

import csv
import hmac
import io
import re
import unicodedata
from dataclasses import dataclass
from datetime import UTC, datetime
from hashlib import sha256

from api.domain.models import DomainError, ImportRowError, identifier, integer

MAX_BYTES = 262144
MAX_ROWS = 100


def digits(text: str) -> str:
    return "".join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in text)


def normalize_reference(text: str) -> str:
    text = digits(text).strip()
    if len(text) > 128 or not re.fullmatch(r"[A-Za-z0-9 -]+", text):
        raise DomainError("invalid_reference", "Invalid transaction reference", 422)
    value = re.sub(r"[ -]", "", text).upper()
    if not value or len(value) > 64:
        raise DomainError("invalid_reference", "Invalid transaction reference", 422)
    return value


def reference_digest(seller_id: str, reference: str, key: bytes) -> str:
    identifier(seller_id)
    if len(key) < 32:
        raise DomainError(
            "reference_key_required", "Reference-matching key is not configured", 503
        )
    payload = (seller_id + "\0" + normalize_reference(reference)).encode()
    return hmac.new(key, payload, sha256).hexdigest()


def parse_amount(text: str) -> int:
    value = re.sub(r"^(?:PKR|RS\.?)\s*", "", digits(text).strip(), flags=re.IGNORECASE)
    if value.endswith("/-"):
        value = value[:-2].strip()
    if len(value) > 32 or not re.fullmatch(
        r"(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]{1,2})?", value
    ):
        raise DomainError("invalid_amount", "Invalid PKR credit amount", 422)
    whole, _, fraction = value.replace(",", "").partition(".")
    return integer(int(whole) * 100 + int(fraction.ljust(2, "0") or "0"), minimum=1)


def parse_time(text: str) -> datetime:
    try:
        value = datetime.fromisoformat(digits(text).strip())
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Timezone required")
        return value.astimezone(UTC)
    except (ValueError, OverflowError) as exc:
        raise DomainError(
            "invalid_time", "ISO timestamp with timezone required", 422
        ) from exc


@dataclass(frozen=True)
class ParsedRow:
    reference: str
    amount_paisa: int
    ts: datetime
    sender_last4: str | None


@dataclass(frozen=True)
class ParsedCsv:
    rows: tuple[ParsedRow, ...]
    errors: tuple[ImportRowError, ...]
    row_count: int


ALIASES = {
    "transactionid": "reference",
    "txnid": "reference",
    "reference": "reference",
    "transactionreference": "reference",
    "amount": "amount",
    "credit": "amount",
    "creditamount": "amount",
    "timestamp": "timestamp",
    "datetime": "timestamp",
    "date": "timestamp",
    "senderlast4": "last4",
    "last4": "last4",
    "direction": "direction",
    "type": "direction",
}


def parse_csv(text: str) -> ParsedCsv:
    try:
        size = len(text.encode("utf-8"))
    except UnicodeEncodeError as exc:
        raise DomainError("invalid_csv", "CSV must be valid UTF-8", 422) from exc
    if size > MAX_BYTES:
        raise DomainError("import_too_large", "CSV exceeds 256 KiB", 413)
    if "\x00" in text:
        raise DomainError("invalid_csv", "Invalid CSV", 422)
    try:
        reader = csv.reader(io.StringIO(text.removeprefix("\ufeff")), strict=True)
        header = next(reader, [])
        names = [re.sub(r"[ _-]", "", name).casefold() for name in header]
        columns = [ALIASES.get(name, "ignored:" + name) for name in names]
        if (
            not 3 <= len(header) <= 32
            or len(set(columns)) != len(columns)
            or not {"reference", "amount", "timestamp"}.issubset(columns)
        ):
            raise DomainError(
                "invalid_headers",
                "Unique reference, amount and timestamp columns required",
                422,
            )
        rows, errors = [], []
        count = 0
        for number, cells in enumerate(reader, start=2):
            if not cells or all(not cell.strip() for cell in cells):
                continue
            count += 1
            if count > MAX_ROWS:
                raise DomainError("import_too_large", "CSV exceeds 100 records", 413)
            if len(cells) != len(columns):
                errors.append(ImportRowError(number, "invalid_columns"))
                continue
            fields = dict(zip(columns, cells, strict=True))
            try:
                if fields.get("direction", "credit").strip().casefold() not in {
                    "credit",
                    "cr",
                    "received",
                    "in",
                }:
                    raise DomainError(
                        "not_credit", "Only credit rows are imported", 422
                    )
                last4 = digits(fields.get("last4", "")).strip() or None
                if last4 is not None and not re.fullmatch(r"[0-9]{4}", last4):
                    raise DomainError(
                        "invalid_sender", "Sender last four digits required", 422
                    )
                rows.append(
                    ParsedRow(
                        normalize_reference(fields["reference"]),
                        parse_amount(fields["amount"]),
                        parse_time(fields["timestamp"]),
                        last4,
                    )
                )
            except DomainError as exc:
                errors.append(ImportRowError(number, exc.code))
        return ParsedCsv(tuple(rows), tuple(errors), count)
    except csv.Error as exc:
        raise DomainError("invalid_csv", "Malformed CSV", 422) from exc
