"""Evidence object protocol and synthetic test storage."""

from threading import RLock
from typing import Protocol

from api.domain.evidence import MAX_DISPLAY_BYTES, object_key
from api.domain.models import DomainError
from api.domain.voice import voice_key


class EvidenceStorage(Protocol):
    def retire(self, seller_id: str, eid: str) -> None: ...
    def retire_voice(self, seller_id: str, vid: str) -> None: ...
    def delete_voice(self, seller_id: str, vid: str) -> None: ...
    def put_voice(self, seller_id: str, vid: str, data: bytes) -> None: ...
    def read_voice(self, seller_id: str, vid: str, expected_size: int) -> bytes: ...
    def put(self, seller_id: str, eid: str, data: bytes) -> None: ...
    def read(self, seller_id: str, eid: str, expected_size: int) -> bytes: ...
    def delete(self, seller_id: str, eid: str) -> None: ...
    def erase_tenant_batch(self, seller_id: str, limit: int = 20) -> bool: ...


class MemoryEvidenceStorage:
    def retire(self, seller_id: str, eid: str) -> None:
        object_key(seller_id, eid)
        self._retire(seller_id, eid)

    def retire_voice(self, seller_id: str, vid: str) -> None:
        voice_key(seller_id, vid)
        self._retire(seller_id, vid)

    def _retire(self, sid: str, asset_id: str) -> None:
        with self._lock:
            if self.fail_writes:
                raise DomainError(
                    "storage_unavailable", "Private media retirement unavailable", 503
                )
            # Keep a content-free creation barrier. A late create-only upload
            # cannot resurrect bytes after retention removed their metadata.
            self.objects[sid, asset_id] = b""

    def delete_voice(self, seller_id: str, vid: str) -> None:
        voice_key(seller_id, vid)
        with self._lock:
            self.objects.pop((seller_id, vid), None)

    def put_voice(self, seller_id: str, vid: str, data: bytes) -> None:
        voice_key(seller_id, vid)
        self.put(seller_id, vid, data)

    def read_voice(self, seller_id: str, vid: str, expected_size: int) -> bytes:
        voice_key(seller_id, vid)
        return self.read(seller_id, vid, expected_size)

    def delete(self, seller_id: str, eid: str) -> None:
        object_key(seller_id, eid)
        with self._lock:
            self.objects.pop((seller_id, eid), None)

    def erase_tenant_batch(self, seller_id: str, limit: int = 20) -> bool:
        object_key(seller_id, "scope-check")
        with self._lock:
            keys = [key for key in self.objects if key[0] == seller_id][:limit]
            for key in keys:
                del self.objects[key]
            return not any(key[0] == seller_id for key in self.objects)

    """Synthetic test double, never selected automatically by API composition."""

    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], bytes] = {}
        self.fail_writes = False
        self._lock = RLock()

    def put(self, seller_id: str, eid: str, data: bytes) -> None:
        object_key(seller_id, eid)
        with self._lock:
            if self.fail_writes:
                raise DomainError(
                    "storage_unavailable", "Evidence storage unavailable", 503
                )
            previous = self.objects.get((seller_id, eid))
            if previous is not None and previous != data:
                raise DomainError("storage_conflict", "Stored evidence differs", 503)
            self.objects[seller_id, eid] = data

    def read(self, seller_id: str, eid: str, expected_size: int) -> bytes:
        object_key(seller_id, eid)
        with self._lock:
            data = self.objects.get((seller_id, eid))
            if data is None or len(data) > MAX_DISPLAY_BYTES:
                raise DomainError(
                    "storage_unavailable", "Evidence storage unavailable", 503
                )
            return data
