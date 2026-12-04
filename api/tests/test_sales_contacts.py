import pytest
from cryptography.fernet import Fernet

from api.domain.jobs import JobKind, JobStatus
from api.domain.models import DomainError
from api.domain.sales import SalesState
from api.security.customer_vault import CustomerVault
from api.security.sealed_text import SealedTextVault
from api.services.commerce import CommerceService
from api.services.customers import CustomerService
from api.services.sales import SalesHandler
from api.services.sales_contacts import contact_turn
from api.tests.test_messages import setup
from api.tests.test_sales import Extractor


def test_contact_labels_are_local_and_ambiguous_or_financial_values_fail_closed() -> (
    None
):
    turn = contact_turn(
        "2 boxes prepaid\nNaam: Synthetic buyer\nPhone: 03001234567\nPata: Synthetic street"
    )
    assert (
        turn.fields["phone"] == "+923001234567"
        and turn.shopping_text == "2 boxes prepaid"
    )
    for text in [
        "Phone: 03001234567\nPhone: 03007654321",
        "Name: Account 1234567890123",
        "Phone: 1234567890123",
    ]:
        with pytest.raises(DomainError):
            contact_turn(text)


@pytest.mark.parametrize("split_details", [False, True])
def test_sales_collects_encrypted_details_and_changed_profile_invalidates_quote(
    split_details: bool,
) -> None:
    messages, jobs, repo, actor = setup()
    customers = CustomerService(
        repo,
        CustomerVault(Fernet.generate_key()),
        b"synthetic-reference-key-for-tests-only",
        messages.clock,
    )
    messages.text_vault = SealedTextVault(customers.vault.fernet)
    commerce = CommerceService(repo, clock=messages.clock)
    product = commerce.create_product(actor, "product", "Box", 150000, 140000, 5)
    extractor = Extractor(product.id)
    jobs.handlers[JobKind.SALES_MESSAGE] = SalesHandler(
        messages, commerce, extractor, customers=customers
    )

    def send(key: str, text: str) -> None:
        job = messages.ingest_text(actor, key, "conversation", key, text)
        result = jobs.run_once(actor, job.id, "worker")
        assert result is not None and result.status == JobStatus.SUCCEEDED

    send("first", "2 boxes prepaid")
    state = SalesState.model_validate_json(
        messages.get_conversation(actor, "conversation").sales_state or "{}"
    )
    assert not state.quote_id and state.items
    details = [
        "Name: Synthetic buyer",
        "Phone: 03001234567",
        "Address: Synthetic street",
    ]
    for index, text in enumerate(details if split_details else ["\n".join(details)]):
        send(f"details-{index}", text)
    state = SalesState.model_validate_json(
        messages.get_conversation(actor, "conversation").sales_state or "{}"
    )
    assert state.quote_id and state.profile_version == 1 and extractor.calls == 1
    with repo.transaction(actor.seller_id) as data:
        assert "Synthetic buyer" not in repr(
            data.customers
        ) and "03001234567" not in repr(data.customers)
        assert not data.orders
        assert "03001234567" not in repr(
            data.messages
        ) and "Synthetic buyer" not in repr(data.messages)
    profile = customers.get(actor, "customer")
    customers.upsert(
        actor,
        "edit",
        "customer",
        profile.version,
        profile.name,
        profile.phone,
        "Another synthetic street",
        "",
        "en",
    )
    send("confirm", "confirm " + str(state.quote_id))
    with repo.transaction(actor.seller_id) as data:
        assert not data.orders and not data.allocations
    send("fresh", "2 boxes prepaid")
    state = SalesState.model_validate_json(
        messages.get_conversation(actor, "conversation").sales_state or "{}"
    )
    assert state.quote_id and state.profile_version == 2
    send("fresh-confirm", "confirm " + str(state.quote_id))
    with repo.transaction(actor.seller_id) as data:
        assert len(data.orders) == 1 and data.products[product.id].reserved == 2
        assert not data.allocations and not data.approvals
