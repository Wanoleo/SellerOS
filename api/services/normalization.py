"""Privacy-preserving Pakistan contact normalization; names remain advisory."""

import hmac
import re
import unicodedata

from api.domain.models import DomainError, identifier
from api.services.statement_csv import digits


def phone_e164(value: str) -> str:
    if not isinstance(value, str) or len(value) > 40:
        raise DomainError("invalid_phone", "Invalid phone number", 422)
    normalized = re.sub(r"[ ()-]", "", digits(value))
    if normalized.startswith("0092"):
        normalized = "+92" + normalized[4:]
    elif normalized.startswith("03"):
        normalized = "+92" + normalized[1:]
    if not re.fullmatch(r"\+923[0-9]{9}", normalized):
        raise DomainError("invalid_phone", "Pakistan mobile number required", 422)
    return normalized


def phone_digest(seller_id: str, value: str, key: bytes) -> str:
    identifier(seller_id)
    if len(key) < 32:
        raise DomainError("key_required", "Contact matching is not configured", 503)
    return hmac.digest(
        key, ("phone\0" + seller_id + "\0" + phone_e164(value)).encode(), "sha256"
    ).hex()


def advisory_name(value: str) -> str:
    if not isinstance(value, str) or len(value) > 200:
        raise DomainError("invalid_name", "Bounded name required", 422)
    folded = unicodedata.normalize("NFKD", value).casefold()
    return " ".join("".join(c for c in folded if c.isalpha() or c.isspace()).split())
