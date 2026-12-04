"""Separate bounded live-feed capacity, scoped by authenticated seller and user."""

from threading import Lock

from api.domain.models import Actor, DomainError


class StreamPermit:
    def __init__(self, owner: StreamLimits, key: tuple[str, str]) -> None:
        self.owner, self.key, self.released = owner, key, False

    def release(self) -> None:
        with self.owner.lock:
            if self.released:
                return
            self.released = True
            self.owner.users[self.key] -= 1
            self.owner.tenants[self.key[0]] -= 1
            self.owner.active -= 1
            if self.owner.users[self.key] == 0:
                del self.owner.users[self.key]
            if self.owner.tenants[self.key[0]] == 0:
                del self.owner.tenants[self.key[0]]


class StreamLimits:
    def __init__(self) -> None:
        self.lock = Lock()
        self.active = 0
        self.users: dict[tuple[str, str], int] = {}
        self.tenants: dict[str, int] = {}

    def acquire(self, actor: Actor) -> StreamPermit:
        key = (actor.seller_id, actor.uid)
        with self.lock:
            if (
                self.users.get(key, 0) >= 2
                or self.tenants.get(actor.seller_id, 0) >= 4
                or self.active >= 8
            ):
                raise DomainError(
                    "stream_limit", "Live feed connection limit exceeded", 429
                )
            self.active += 1
            self.users[key] = self.users.get(key, 0) + 1
            self.tenants[actor.seller_id] = self.tenants.get(actor.seller_id, 0) + 1
        return StreamPermit(self, key)
