"""Explicit private GCS adapter. Constructed only by the production factory."""

import os
import re
from datetime import timedelta
from typing import Any

from google.api_core.exceptions import GoogleAPICallError, NotFound, PreconditionFailed
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.cloud import storage  # type: ignore[attr-defined]
from google.cloud.storage.exceptions import DataCorruption, InvalidResponse  # type: ignore[import-untyped]
from requests.exceptions import RequestException

from api.domain.evidence import MAX_DISPLAY_BYTES, object_key
from api.domain.models import DomainError

EMULATOR_VARIABLES = (
    "FIRESTORE_EMULATOR_HOST",
    "FIREBASE_AUTH_EMULATOR_HOST",
    "FIREBASE_STORAGE_EMULATOR_HOST",
    "STORAGE_EMULATOR_HOST",
)


def require_cloud(project: str, bucket: str) -> None:
    if (
        not re.fullmatch(r"[a-z][a-z0-9-]{4,61}[a-z0-9]", project)
        or project.startswith("demo-")
        or not re.fullmatch(r"[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]", bucket)
        or any(os.environ.get(name) for name in EMULATOR_VARIABLES)
    ):
        raise DomainError(
            "cloud_configuration",
            "Explicit non-emulator project and private bucket required",
            503,
        )


class CloudEvidenceStorage:
    def retire(self, seller_id: str, eid: str) -> None:
        from api.security.media_retirement import retire_object

        retire_object(self, object_key(seller_id, eid))

    def retire_voice(self, seller_id: str, vid: str) -> None:
        from api.domain.voice import voice_key
        from api.security.media_retirement import retire_object

        retire_object(self, voice_key(seller_id, vid))

    def delete_voice(self, seller_id: str, vid: str) -> None:
        from api.security.voice_objects import delete_voice

        delete_voice(self, seller_id, vid)

    def put_voice(self, seller_id: str, vid: str, data: bytes) -> None:
        from api.security.voice_objects import put_voice

        put_voice(self, seller_id, vid, data)

    def read_voice(self, seller_id: str, vid: str, expected_size: int) -> bytes:
        from api.security.voice_objects import read_voice

        return read_voice(self, seller_id, vid, expected_size)

    def delete(self, seller_id: str, eid: str) -> None:
        self._guard()
        try:
            self.bucket.blob(object_key(seller_id, eid)).delete(timeout=5, retry=None)
        except NotFound:
            return
        except (GoogleAPICallError, GoogleAuthError, RequestException) as exc:
            raise DomainError(
                "storage_unavailable", "Evidence deletion unavailable", 503
            ) from exc

    def erase_tenant_batch(self, seller_id: str, limit: int = 20) -> bool:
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
        except (GoogleAPICallError, GoogleAuthError, RequestException) as exc:
            raise DomainError(
                "storage_unavailable", "Evidence deletion unavailable", 503
            ) from exc

    def __init__(
        self,
        project: str,
        bucket: str,
        credentials: Any,
        signer_email: str | None = None,
    ) -> None:
        require_cloud(project, bucket)
        if signer_email is not None and not re.fullmatch(
            r"[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com", signer_email
        ):
            raise DomainError(
                "cloud_configuration", "Invalid signing service account", 503
            )
        self.project, self.bucket_name, self.credentials = project, bucket, credentials
        self.signer_email = signer_email
        self.client = storage.Client(project=project, credentials=credentials)
        self.bucket = self.client.bucket(bucket)

    def _guard(self) -> None:
        require_cloud(self.project, self.bucket_name)
        if self.client._connection.API_BASE_URL != "https://storage.googleapis.com":
            raise DomainError(
                "cloud_configuration", "Unexpected object storage endpoint", 503
            )

    def put(self, seller_id: str, eid: str, data: bytes) -> None:
        self._guard()
        if not 0 < len(data) <= MAX_DISPLAY_BYTES:
            raise DomainError("invalid_storage", "Evidence size requires review", 503)
        try:
            self.bucket.blob(object_key(seller_id, eid)).upload_from_string(
                data,
                content_type="image/png",
                if_generation_match=0,
                timeout=5,
                retry=None,
            )
        except PreconditionFailed:
            if self.read(seller_id, eid, len(data)) != data:
                raise DomainError(
                    "storage_conflict", "Stored evidence differs", 503
                ) from None
        except (
            GoogleAPICallError,
            GoogleAuthError,
            RequestException,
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
            data = self.bucket.blob(object_key(seller_id, eid)).download_as_bytes(
                start=0, end=expected_size - 1, timeout=5, retry=None
            )
            if not isinstance(data, bytes) or len(data) != expected_size:
                raise DomainError(
                    "invalid_storage", "Evidence content requires review", 503
                )
            return data
        except (
            GoogleAPICallError,
            GoogleAuthError,
            RequestException,
            DataCorruption,
            InvalidResponse,
        ) as exc:
            raise DomainError(
                "storage_unavailable", "Evidence storage unavailable", 503
            ) from exc

    def signed_url(self, seller_id: str, eid: str) -> str:
        self._guard()
        if self.signer_email is None:
            raise DomainError(
                "signing_unavailable", "Private URL signing is not configured", 503
            )
        try:
            # Keyless IAM signing uses the explicitly configured runtime identity.
            self.credentials.refresh(GoogleRequest())
            result = self.bucket.blob(object_key(seller_id, eid)).generate_signed_url(
                version="v4",
                expiration=timedelta(minutes=5),
                method="GET",
                response_type="image/png",
                response_disposition='inline; filename="receipt.png"',
                service_account_email=self.signer_email,
                access_token=self.credentials.token,
            )
            if not isinstance(result, str) or not result.startswith(
                "https://storage.googleapis.com/"
            ):
                raise DomainError(
                    "signing_unavailable", "Private URL signing failed", 503
                )
            return result
        except (
            GoogleAPICallError,
            GoogleAuthError,
            RequestException,
            ValueError,
            TypeError,
        ) as exc:
            raise DomainError(
                "signing_unavailable", "Private URL signing failed", 503
            ) from exc

    def close(self) -> None:
        self.client.close()
