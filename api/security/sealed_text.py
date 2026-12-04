"""Small encrypted text envelopes bound to tenant, record and purpose."""

import json

from cryptography.fernet import Fernet, InvalidToken

from api.domain.messages import validate_text
from api.domain.models import DomainError, identifier


class SealedTextVault:
    def __init__(self, fernet: Fernet) -> None:
        self.fernet = fernet

    def seal(self, sid: str, rid: str, purpose: str, text: str) -> str:
        validate_text(text)
        values = [identifier(sid), identifier(rid), identifier(purpose), text]
        return self.fernet.encrypt(
            json.dumps(values, ensure_ascii=False).encode()
        ).decode("ascii")

    def open(self, sid: str, rid: str, purpose: str, sealed: str) -> str:
        try:
            values = json.loads(self.fernet.decrypt(sealed.encode("ascii")))
            if (
                not isinstance(values, list)
                or len(values) != 4
                or values[:3] != [sid, rid, purpose]
            ):
                raise ValueError("Scope mismatch")
            validate_text(values[3])
            return str(values[3])
        except (InvalidToken, ValueError, TypeError, UnicodeError) as exc:
            raise DomainError(
                "invalid_storage", "Encrypted text requires review", 503
            ) from exc
