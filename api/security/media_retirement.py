"""Erase bytes while retaining a zero-byte barrier against late create-only uploads."""

from google.api_core.exceptions import GoogleAPICallError
from google.auth.exceptions import GoogleAuthError
from google.cloud.storage.exceptions import DataCorruption, InvalidResponse  # type: ignore[import-untyped]
from requests.exceptions import RequestException

from api.domain.models import DomainError
from api.security.voice_objects import PrivateBucket


def retire_object(store: PrivateBucket, fixed_key: str) -> None:
    store._guard()
    try:
        # Callers construct this key from validated seller/asset IDs after the
        # durable purging fence. Overwrite atomically, including absent objects.
        # The opaque zero-byte marker contains no image/audio/customer payload.
        store.bucket.blob(fixed_key).upload_from_string(
            b"", content_type="application/octet-stream", timeout=5, retry=None
        )
    except (
        GoogleAPICallError,
        GoogleAuthError,
        RequestException,
        DataCorruption,
        InvalidResponse,
    ) as exc:
        raise DomainError(
            "storage_unavailable", "Private media retirement unavailable", 503
        ) from exc
