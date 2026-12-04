"""Authenticated encryption, with tenant/customer IDs sealed into each envelope."""

import json

from cryptography.fernet import Fernet, InvalidToken

from api.domain.models import DomainError, identifier


class CustomerVault:
    def __init__(self, key: bytes) -> None:
        try:
            self.fernet = Fernet(key)
        except (ValueError, TypeError) as exc:
            raise DomainError(
                "customer_key_required", "Customer encryption key is invalid", 503
            ) from exc

    def seal(self, sid: str, cid: str, values: dict[str, str]) -> str:
        envelope = {
            "seller_id": identifier(sid),
            "customer_id": identifier(cid),
            "values": values,
        }
        return self.fernet.encrypt(
            json.dumps(envelope, sort_keys=True, ensure_ascii=True).encode()
        ).decode("ascii")

    def open(self, sid: str, cid: str, sealed: str) -> dict[str, str]:
        try:
            envelope = json.loads(self.fernet.decrypt(sealed.encode("ascii")))
            values = envelope["values"]
            if (
                envelope["seller_id"] != sid
                or envelope["customer_id"] != cid
                or not isinstance(values, dict)
            ):
                raise ValueError("Invalid scope")
            if set(values) != {"name", "phone", "address", "preferences"} or any(
                not isinstance(value, str) for value in values.values()
            ):
                raise ValueError("Invalid profile")
            return values
        except (InvalidToken, ValueError, TypeError, KeyError, UnicodeError) as exc:
            raise DomainError(
                "invalid_storage", "Customer profile requires review", 503
            ) from exc
