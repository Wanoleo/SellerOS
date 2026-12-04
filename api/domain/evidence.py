from dataclasses import dataclass, replace
from datetime import datetime, timedelta

from api.domain.models import DomainError, identifier, integer

MAX_UPLOAD_BYTES = 1_048_576
MAX_DISPLAY_BYTES = 4_194_304
MAX_PIXELS = 4_000_000
MAX_DIMENSION = 4096


def object_key(seller_id: str, eid: str) -> str:
    return f"sellers/{identifier(seller_id)}/evidence/{identifier(eid)}/display.png"


@dataclass(frozen=True)
class Evidence:
    id: str
    file_ref: str
    sha256: str
    display_sha256: str
    dhash: str
    original_mime_type: str
    original_size: int
    display_size: int
    width: int
    height: int
    had_exif: bool
    received_at: datetime
    status: str = "pending"
    version: int = 1
    metadata_anomaly: bool = False

    def __post_init__(self) -> None:
        identifier(self.id)
        for digest, length in (
            (self.sha256, 64),
            (self.display_sha256, 64),
            (self.dhash, 16),
        ):
            if (
                not isinstance(digest, str)
                or len(digest) != length
                or any(c not in "0123456789abcdef" for c in digest)
            ):
                raise DomainError("invalid_evidence", "Invalid evidence digest", 422)
        parts = self.file_ref.split("/")
        if (
            len(parts) != 5
            or parts[0] != "sellers"
            or parts[2] != "evidence"
            or parts[3] != self.id
            or parts[4] != "display.png"
        ):
            raise DomainError("invalid_evidence", "Invalid evidence reference", 422)
        identifier(parts[1])
        for value in (
            self.original_size,
            self.display_size,
            self.width,
            self.height,
            self.version,
        ):
            integer(value, minimum=1)
        if (
            self.original_size > MAX_UPLOAD_BYTES
            or self.display_size > MAX_DISPLAY_BYTES
            or max(self.width, self.height) > MAX_DIMENSION
            or self.width * self.height > MAX_PIXELS
            or type(self.had_exif) is not bool
            or type(self.metadata_anomaly) is not bool
            or self.original_mime_type not in {"image/jpeg", "image/png", "image/webp"}
            or (self.status, self.version)
            not in {("pending", 1), ("ready", 2), ("purging", 3)}
        ):
            raise DomainError("invalid_evidence", "Invalid evidence metadata", 422)
        if not isinstance(
            self.received_at, datetime
        ) or self.received_at.utcoffset() != timedelta(0):
            raise DomainError("invalid_time", "UTC timestamp required", 422)


def check_evidence_update(old: Evidence | None, new: Evidence) -> None:
    if (
        old is not None
        and old.status in {"pending", "ready"}
        and replace(old, status="purging", version=3) == new
    ):
        return
    if (old is None and new.status == "pending" and new.version == 1) or (
        old is not None
        and old.status == "pending"
        and replace(old, status="ready", version=2) == new
    ):
        return
    raise DomainError("immutable_evidence", "Evidence metadata is immutable", 409)
