"""Explicit loopback GCS-compatible emulator; no cloud credential fallback."""

import os
from threading import RLock

from google.api_core.exceptions import GoogleAPICallError, NotFound, PreconditionFailed
from google.auth.credentials import AnonymousCredentials
from google.auth.exceptions import TransportError
from google.cloud import storage  # type: ignore[attr-defined]
from google.cloud.storage.exceptions import DataCorruption, InvalidResponse  # type: ignore[import-untyped]
from requests.exceptions import RequestException

from api.domain.evidence import MAX_DISPLAY_BYTES, object_key
from api.domain.models import DomainError
from api.security.emulator import require_loopback_host


class EmulatorEvidenceStorage:
    # The emulator ignores GCS generation preconditions. Serialize adapter writes
    # across app instances in the single-process local API and check content.
    # Production uses CloudEvidenceStorage and server-side GCS preconditions.
    _writes = RLock()

    def retire(self, seller_id: str, eid: str) -> None:
        from api.security.media_retirement import retire_object

        with self._writes:
            retire_object(self, object_key(seller_id, eid))

    def retire_voice(self, seller_id: str, vid: str) -> None:
        from api.domain.voice import voice_key
        from api.security.media_retirement import retire_object

        with self._writes:
            retire_object(self, voice_key(seller_id, vid))

    def delete_voice(self, seller_id: str, vid: str) -> None:
        from api.security.voice_objects import delete_voice

        with self._writes:
            delete_voice(self, seller_id, vid)

    def put_voice(self, seller_id: str, vid: str, data: bytes) -> None:
        from api.domain.voice import MAX_VOICE_BYTES, voice_key

        if not 0 < len(data) <= MAX_VOICE_BYTES:
            raise DomainError("invalid_voice", "Voice byte limit exceeded", 413)
        self._create_bytes(voice_key(seller_id, vid), data, "audio/wav")

    def read_voice(self, seller_id: str, vid: str, expected_size: int) -> bytes:
        from api.security.voice_objects import read_voice

        return read_voice(self, seller_id, vid, expected_size)

    def delete(self, seller_id: str, eid: str) -> None:
        self._guard()
        try:
            self.bucket.blob(object_key(seller_id, eid)).delete(timeout=5, retry=None)
        except NotFound:
            return
        except (GoogleAPICallError, RequestException, TransportError) as exc:
            raise DomainError(
                "storage_unavailable", "Evidence deletion unavailable", 503
            ) from exc

    def erase_tenant_batch(self, seller_id: str, limit: int = 20) -> bool:
        with self._writes:
            return self._erase_tenant_batch(seller_id, limit)

    def _erase_tenant_batch(self, seller_id: str, limit: int) -> bool:
        self._guard()
        prefix = object_key(seller_id, "scope-check").split("/evidence/", 1)[0] + "/"
        try:
            blobs = list(
                self.client.list_blobs(
                    self.bucket, prefix=prefix, max_results=limit, timeout=5, retry=None
                )
            )
            for blob in blobs:
                if not blob.name.startswith(prefix):
                    raise DomainError("invalid_storage", "Invalid erasure scope", 503)
                try:
                    blob.delete(timeout=5, retry=None)
                except NotFound:
                    pass
            return len(blobs) < limit
        except (GoogleAPICallError, RequestException, TransportError) as exc:
            raise DomainError(
                "storage_unavailable", "Evidence deletion unavailable", 503
            ) from exc

    def __init__(self, project: str, host: str) -> None:
        require_loopback_host(host)
        if (
            not project.startswith("demo-")
            or os.environ.get("FIREBASE_STORAGE_EMULATOR_HOST") != host
        ):
            raise DomainError(
                "emulator_required", "Matching demo storage emulator required", 503
            )
        self.host = host
        credentials = AnonymousCredentials()  # type: ignore[no-untyped-call]
        self.client = storage.Client(
            project=project,
            credentials=credentials,
            client_options={"api_endpoint": "http://" + host},
            use_auth_w_custom_endpoint=False,
            extra_headers={"Authorization": "Bearer owner"},
        )  # Public emulator-only admin marker.
        self.bucket = self.client.bucket(project + ".appspot.com")

    def _guard(self) -> None:
        require_loopback_host(self.host)
        if (
            os.environ.get("FIREBASE_STORAGE_EMULATOR_HOST") != self.host
            or self.client._connection.API_BASE_URL != "http://" + self.host
        ):
            raise DomainError(
                "emulator_required", "Storage emulator configuration changed", 503
            )

    def put(self, seller_id: str, eid: str, data: bytes) -> None:
        if not 0 < len(data) <= MAX_DISPLAY_BYTES:
            raise DomainError("invalid_storage", "Evidence size requires review", 503)
        self._create_bytes(object_key(seller_id, eid), data, "image/png")

    def _create_bytes(self, key: str, data: bytes, mime: str) -> None:
        with self._writes:
            self._create_bytes_locked(key, data, mime)

    def _create_bytes_locked(self, key: str, data: bytes, mime: str) -> None:
        self._guard()
        try:
            existing = self.bucket.blob(key)
            try:
                existing.reload(timeout=5, retry=None)
            except NotFound:
                pass
            else:
                if existing.size != len(data):
                    raise DomainError(
                        "storage_conflict", "Stored media differs or is retired", 503
                    )
                previous = self.bucket.blob(key).download_as_bytes(
                    start=0, end=len(data) - 1, timeout=5, retry=None
                )
                if previous != data:
                    raise DomainError("storage_conflict", "Stored media differs", 503)
                return
            self.bucket.blob(key).upload_from_string(
                data,
                content_type=mime,
                if_generation_match=0,
                timeout=5,
                retry=None,
            )
        except PreconditionFailed:
            raise DomainError(
                "storage_conflict", "Concurrent media change; retry safely", 503
            ) from None
        except (
            GoogleAPICallError,
            RequestException,
            TransportError,
            DataCorruption,
            InvalidResponse,
        ) as exc:
            raise DomainError(
                "storage_unavailable", "Evidence storage unavailable", 503
            ) from exc

    def read(self, seller_id: str, eid: str, expected_size: int) -> bytes:
        self._guard()
        if not 0 < expected_size <= MAX_DISPLAY_BYTES:
            raise DomainError("invalid_storage", "Evidence size requires review", 503)
        try:
            blob = self.bucket.blob(object_key(seller_id, eid))
            blob.reload(timeout=5, retry=None)
            if blob.size != expected_size:
                raise DomainError(
                    "invalid_storage", "Evidence size requires review", 503
                )
            # Use a fresh reference so metadata cannot select the download URL.
            payload = self.bucket.blob(object_key(seller_id, eid)).download_as_bytes(
                start=0, end=expected_size - 1, timeout=5, retry=None
            )
            if not isinstance(payload, bytes):
                raise DomainError(
                    "invalid_storage", "Evidence content requires review", 503
                )
            return payload
        except (
            GoogleAPICallError,
            RequestException,
            TransportError,
            DataCorruption,
            InvalidResponse,
        ) as exc:
            raise DomainError(
                "storage_unavailable", "Evidence storage unavailable", 503
            ) from exc

    def close(self) -> None:
        self.client.close()
