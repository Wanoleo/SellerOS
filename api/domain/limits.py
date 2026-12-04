from dataclasses import dataclass

from api.domain.models import DomainError, identifier, integer


@dataclass(frozen=True)
class RateWindow:
    id: str
    bucket: int
    count: int
    version: int = 1

    def __post_init__(self) -> None:
        identifier(self.id)
        integer(self.bucket)
        integer(self.count, minimum=1)
        integer(self.version, minimum=1)


def check_window_update(old: RateWindow | None, new: RateWindow) -> None:
    valid = (
        new.version == 1 and new.count == 1
        if old is None
        else new.id == old.id
        and new.version == old.version + 1
        and new.bucket >= old.bucket
        and new.count == (old.count + 1 if new.bucket == old.bucket else 1)
    )
    if not valid:
        raise DomainError("invalid_rate_window", "Invalid quota update", 503)
