"""Owner-managed staff grants/revocations. Ownership transfer is deliberately separate."""

from api.domain.models import Actor, DomainError, Membership, identifier, integer
from api.repo.base import UnitOfWork
from api.services.commerce import CommerceService


class MembershipService(CommerceService):
    def list_members(
        self, actor: Actor, limit: int = 50, cursor: str | None = None
    ) -> list[Membership]:
        self.authorize(actor, owner_only=True)
        self._page(limit, cursor)
        return self._read(actor, lambda uow: uow.list_members(limit, cursor))

    def change(
        self, actor: Actor, key: str, uid: str, expected_version: int, role: str | None
    ) -> Membership:
        self.require_human()
        identifier(uid)
        integer(expected_version, minimum=0)
        if role not in {"staff", None}:
            raise DomainError(
                "invalid_role", "Only staff access can be managed here", 422
            )

        def work(uow: UnitOfWork) -> Membership:
            old = uow.get_member(uid)
            if uid == actor.uid or (old is not None and old.role == "owner"):
                raise DomainError(
                    "owner_protected", "Owner membership requires separate review", 403
                )
            if (old.version if old else 0) != expected_version:
                raise DomainError(
                    "stale_version", "Membership changed; refresh first", 409
                )
            record = Membership(uid, role, expected_version + 1)
            uow.put_member(record)
            self._audit(
                uow, actor, "membership.granted" if role else "membership.revoked", uid
            )
            return record

        return self._mutate(
            actor,
            key,
            "membership.change",
            [uid, expected_version, role],
            work,
            owner_only=True,
        )
