from cryptography.fernet import Fernet

from api.domain.backend import BusinessSettings
from api.domain.models import PaymentMode
from api.security.customer_vault import CustomerVault
from api.services.customers import CustomerService
from api.services.operations import OperationsService
from api.services.reconciliation import RuleReconciler
from api.tests.test_payments import CSV, KEY, evidence, setup


def test_clarification_uses_bound_customer_language_and_requests_mismatched_amount() -> (
    None
):
    payments, repo, actor, pid = setup()
    payments.reconciler = RuleReconciler()
    customers = CustomerService(repo, CustomerVault(Fernet.generate_key()), KEY)
    customers.upsert(
        actor,
        "profile",
        "customer",
        0,
        "Synthetic Buyer",
        "03001234567",
        "Synthetic Street",
        "",
        "roman_ur",
    )
    operations = OperationsService(repo)
    operations.update_settings(actor, "policy", 1, BusinessSettings(language="en"))
    payments.import_statement_csv(actor, "csv", CSV)
    order = payments.confirm_order(
        actor, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(
        actor, "claim", order.id, order.version, evidence(amount_paisa=499900)
    )
    payments.reconcile_claim(actor, "review", claim.id, claim.version)
    draft = operations.list_drafts(actor)[0]
    assert draft.language == "roman_ur"
    assert "raqam" in draft.text.casefold()
    assert "fraud" not in draft.text.casefold() and draft.status == "pending"


def test_missing_merchant_record_draft_does_not_ask_customer_to_import_bank_records() -> (
    None
):
    payments, repo, actor, pid = setup()
    payments.reconciler = RuleReconciler()
    order = payments.confirm_order(
        actor, "order", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(actor, "claim", order.id, order.version, evidence())
    payments.reconcile_claim(actor, "review", claim.id, claim.version)
    draft = OperationsService(repo).list_drafts(actor)[0]
    assert "merchant record" in draft.text.lower()
    assert "payment time" in draft.text.lower()
    assert "sender's last four" not in draft.text.lower()
