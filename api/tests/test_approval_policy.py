import pytest

from api.domain.backend import BusinessSettings
from api.domain.models import Actor, DomainError, PaymentMode, Role
from api.services.operations import OperationsService
from api.tests.test_payments import setup


def test_owner_only_policy_blocks_staff_and_rechecks_earlier_approval() -> None:
    service, repo, owner, pid = setup()
    repo.seed_member(owner.seller_id, "staff", Role.STAFF)
    staff = Actor("staff", owner.seller_id, Role.STAFF)
    order = service.confirm_order(
        owner, "order", "customer", [(pid, 1)], PaymentMode.COD
    )
    approved = service.approve_dispatch(
        staff, "staff-approved", order.id, order.version
    )
    operations = OperationsService(repo)
    operations.update_settings(
        owner,
        "policy",
        1,
        BusinessSettings(
            dispatch_approval_role="owner_only", outbound_approval_role="owner_only"
        ),
    )
    with pytest.raises(DomainError) as earlier:
        service.dispatch_simulated(staff, "dispatch", order.id, approved.version)
    assert earlier.value.code == "owner_approval_required"
    fresh = service.confirm_order(
        owner, "new-order", "other-customer", [(pid, 1)], PaymentMode.COD
    )
    with pytest.raises(DomainError) as denied:
        service.approve_dispatch(staff, "approve-new", fresh.id, fresh.version)
    assert denied.value.status == 403
    owner_approved = service.approve_dispatch(
        owner, "owner-approve", fresh.id, fresh.version
    )
    assert service.dispatch_simulated(staff, "pack", fresh.id, owner_approved.version)


@pytest.mark.parametrize("field", ["dispatch_approval_role", "outbound_approval_role"])
def test_approval_policy_cannot_disable_human_approval(field: str) -> None:
    with pytest.raises(DomainError):
        if field == "dispatch_approval_role":
            BusinessSettings(dispatch_approval_role="automatic")
        else:
            BusinessSettings(outbound_approval_role="automatic")


def test_legacy_client_settings_save_preserves_owner_only_approval_policy() -> None:
    from api.backend_http import SettingsRequest, update_business_settings

    _, repo, owner, _ = setup()
    operations = OperationsService(repo)
    operations.update_settings(
        owner,
        "owner-policy",
        1,
        BusinessSettings(
            dispatch_approval_role="owner_only", outbound_approval_role="owner_only"
        ),
    )
    request = SettingsRequest(expected_version=2, language="ur", max_discount_bps=500)
    saved = update_business_settings(request, owner, operations, "legacy-save")
    assert saved.dispatch_approval_role == "owner_only"
    assert saved.outbound_approval_role == "owner_only"
    assert saved.language == "ur" and saved.max_discount_bps == 500
    assert update_business_settings(request, owner, operations, "legacy-save") == saved


def test_explicit_policy_change_is_distinct_from_omission_for_same_request_key() -> (
    None
):
    from api.backend_http import SettingsRequest, update_business_settings

    _, repo, owner, _ = setup()
    operations = OperationsService(repo)
    operations.update_settings(
        owner,
        "owner-policy",
        1,
        BusinessSettings(
            dispatch_approval_role="owner_only", outbound_approval_role="owner_only"
        ),
    )
    request = SettingsRequest(expected_version=2, language="ur")
    update_business_settings(request, owner, operations, "same-key")
    with pytest.raises(DomainError) as conflict:
        update_business_settings(
            SettingsRequest(
                expected_version=2,
                language="ur",
                dispatch_approval_role="owner_or_staff",
            ),
            owner,
            operations,
            "same-key",
        )
    assert conflict.value.code == "idempotency_conflict"
    saved = update_business_settings(
        SettingsRequest(expected_version=3, dispatch_approval_role="owner_or_staff"),
        owner,
        operations,
        "explicit-change",
    )
    assert saved.dispatch_approval_role == "owner_or_staff"
    assert saved.outbound_approval_role == "owner_only"
    assert saved.language == "ur"
