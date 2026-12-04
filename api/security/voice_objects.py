"""Fixed private voice paths over explicitly composed GCS clients."""

from typing import Any, Protocol

from google.api_core.exceptions import GoogleAPICallError, NotFound, PreconditionFailed
from google.auth.exceptions import GoogleAuthError
from requests.exceptions import RequestException

from api.domain.models import DomainError
from api.domain.voice import MAX_VOICE_BYTES, voice_key


class PrivateBucket(Protocol):
    bucket: Any

    def _guard(self) -> None: ...


def delete_voice(store: PrivateBucket, sid: str, vid: str) -> None:
    store._guard()
    try:
        store.bucket.blob(voice_key(sid, vid)).delete(timeout=5, retry=None)
    except NotFound:
        return
    except (GoogleAPICallError, GoogleAuthError, RequestException) as exc:
        raise DomainError(
            "storage_unavailable", "Voice deletion unavailable", 503
        ) from exc


def put_voice(store: PrivateBucket, sid: str, vid: str, data: bytes) -> None:
    store._guard()
    if not 0 < len(data) <= MAX_VOICE_BYTES:
        raise DomainError("invalid_voice", "Voice byte limit exceeded", 413)
    try:
        store.bucket.blob(voice_key(sid, vid)).upload_from_string(
            data, content_type="audio/wav", if_generation_match=0, retry=None, timeout=5
        )
    except PreconditionFailed:
        if read_voice(store, sid, vid, len(data)) != data:
            raise DomainError("invalid_storage", "Voice content differs", 503) from None
    except (GoogleAPICallError, GoogleAuthError, RequestException) as exc:
        raise DomainError(
            "storage_unavailable", "Voice storage unavailable", 503
        ) from exc


def read_voice(store: PrivateBucket, sid: str, vid: str, size: int) -> bytes:
    store._guard()
    if not 0 < size <= MAX_VOICE_BYTES:
        raise DomainError("invalid_storage", "Invalid voice byte size", 503)
    try:
        key = voice_key(sid, vid)
        blob = store.bucket.blob(key)
        blob.reload(timeout=5, retry=None)
        if blob.size != size:
            raise DomainError("invalid_storage", "Voice size differs", 503)
        data = store.bucket.blob(key).download_as_bytes(
            start=0, end=size - 1, timeout=5, retry=None
        )
        if not isinstance(data, bytes) or len(data) != size:
            raise DomainError("invalid_storage", "Voice content differs", 503)
        return data
    except (GoogleAPICallError, GoogleAuthError, RequestException) as exc:
        raise DomainError(
            "storage_unavailable", "Voice storage unavailable", 503
        ) from exc
