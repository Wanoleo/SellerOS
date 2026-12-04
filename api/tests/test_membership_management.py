import pytest

from api.domain.models import Actor, DomainError, Role
from api.repo.base import UnitOfWork
from api.services.membership import MembershipService
from api.tests.test_payments import setup


def test_owner_add_revoke_replay_and_stale_membership() -> None:
    _, repo, owner, _ = setup()
    service = MembershipService(repo)
    added = service.change(owner, "add", "worker", 0, "staff")
    assert repo.member_role(owner.seller_id, "worker") == Role.STAFF
    assert service.change(owner, "add", "worker", 0, "staff") == added
    with pytest.raises(DomainError):
        service.change(owner, "stale", "worker", 0, None)
    service.change(owner, "remove", "worker", added.version, None)
    assert repo.member_role(owner.seller_id, "worker") is None
    assert service.list_members(owner)[-1].role is None
    events = service.list_audit(owner)
    assert any(
        e.action == "membership.granted" and e.before_hash != e.after_hash
        for e in events
    )


def test_staff_cannot_grant_and_owner_cannot_be_revoked_or_changed() -> None:
    _, repo, owner, _ = setup()
    repo.seed_member(owner.seller_id, "staff", Role.STAFF)
    service = MembershipService(repo)
    with pytest.raises(DomainError):
        service.change(
            Actor("staff", owner.seller_id, Role.STAFF), "bad", "worker", 0, "staff"
        )
    with pytest.raises(DomainError):
        service.change(owner, "self", owner.uid, 1, None)
    with pytest.raises(DomainError):
        service.change(
            Actor(owner.uid, "other", Role.OWNER), "cross", "worker", 0, "staff"
        )


def test_membership_write_rolls_back_and_codec_round_trips() -> None:
    from api.domain.models import Membership
    from api.repo.codec import decode_result, encode_result

    _, repo, owner, _ = setup()
    member = Membership("worker", "staff", 1)
    assert decode_result(encode_result(member)) == member

    def fail(uow: UnitOfWork) -> None:
        uow.put_member(member)
        raise ValueError("rollback")

    with pytest.raises(ValueError):
        repo.run(owner.seller_id, fail)
    assert repo.member_role(owner.seller_id, "worker") is None
