import pytest

from api.domain.messages import Conversation
from api.domain.models import Actor, DomainError, PaymentMode, Role
from api.http import OrderConversationRequest
from api.services.graph import GraphService
from api.tests.test_payments import KEY, TIME, setup


def test_manual_order_can_link_a_real_same_customer_conversation_without_financial_changes() -> (
    None
):
    service, repo, actor, pid = setup()
    order = service.confirm_order(
        actor, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    repo.run(
        actor.seller_id,
        lambda uow: uow.put_conversation(Conversation("real-chat", "customer", TIME)),
    )
    before = service.get_order(actor, order.id)
    linked = service.link_order_conversation(
        actor, "link", order.id, order.version, "real-chat"
    )
    assert linked == before
    snapshot = GraphService(repo, reference_key=KEY).get_graph(actor, order_id=order.id)
    assert any(
        node.kind == "conversation" and node.ref_id == "real-chat"
        for node in snapshot["nodes"]
    )
    assert any(
        edge.kind == "contains" and edge.source == "human" for edge in snapshot["edges"]
    )
    service.link_order_conversation(actor, "link", order.id, order.version, "real-chat")
    with repo.transaction(actor.seller_id) as data:
        assert (
            sum(event.action == "order.conversation_linked" for event in data.audit)
            == 1
        )
        assert not data.allocations and not data.approvals


def test_link_rejects_wrong_customer_other_tenant_and_stale_order() -> None:
    service, repo, actor, pid = setup()
    order = service.confirm_order(
        actor, "order", "customer", [(pid, 1)], PaymentMode.COD
    )
    repo.run(
        actor.seller_id,
        lambda uow: uow.put_conversation(
            Conversation("wrong-chat", "someone-else", TIME)
        ),
    )
    repo.run(
        "other",
        lambda uow: uow.put_conversation(
            Conversation("foreign-chat", "customer", TIME)
        ),
    )
    for cid, version in [
        ("wrong-chat", order.version),
        ("foreign-chat", order.version),
        ("wrong-chat", order.version + 1),
    ]:
        with pytest.raises(DomainError):
            service.link_order_conversation(
                actor, "bad-" + cid + str(version), order.id, version, cid
            )
    with pytest.raises(DomainError):
        service.link_order_conversation(
            Actor(actor.uid, "other", Role.OWNER),
            "other",
            order.id,
            order.version,
            "foreign-chat",
        )
    with repo.transaction(actor.seller_id) as data:
        assert not any(
            event.action == "order.conversation_linked" for event in data.audit
        )


@pytest.mark.parametrize("confirmed", [False, 1, "true", None])
def test_link_route_requires_strict_explicit_human_confirmation(
    confirmed: object,
) -> None:
    with pytest.raises(ValueError):
        OrderConversationRequest.model_validate(
            {"expected_version": 1, "conversation_id": "chat", "confirmed": confirmed}
        )
