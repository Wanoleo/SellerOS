import json
from dataclasses import asdict
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi import Request
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import ValidationError

from api.app import create_app
from api.domain.models import Actor, DomainError, PaymentMode, Role
from api.http import ProductCreate, actor, product_response
from api.repo.memory import MemoryRepository
from api.schemas import ApprovalView, OrderView, ProductView
from api.security.auth import FirebaseTokenVerifier
from api.services.commerce import CommerceService
from api.settings import Settings


def test_openapi_requires_bearer_on_every_tenant_operation() -> None:
    schema = create_app(Settings(app_env="test")).openapi()
    assert len(schema["paths"]) == 72
    assert "post" in schema["paths"]["/sellers/{sid}/conversations"]
    snapshot = json.loads(
        (Path(__file__).parents[1] / "openapi.json").read_text(encoding="utf-8")
    )
    assert schema == snapshot
    for path, operations in schema["paths"].items():
        if path.startswith("/sellers/"):
            for operation in operations.values():
                assert operation["security"] == [{"HTTPBearer": []}]
                assert operation["responses"]["422"]["content"]["application/json"][
                    "schema"
                ] == {"$ref": "#/components/schemas/ErrorView"}


def test_no_unauthenticated_documentation_routes() -> None:
    app = create_app(Settings(app_env="test"))
    assert app.docs_url is None
    assert app.redoc_url is None
    assert app.openapi_url is None


def test_response_schemas_and_bounded_pagination() -> None:
    repo = MemoryRepository()
    repo.seed_member("seller-a", "owner", Role.OWNER)
    repo.seed_member("seller-b", "other", Role.OWNER)
    owner = Actor("owner", "seller-a", Role.OWNER)
    other = Actor("other", "seller-b", Role.OWNER)
    service = CommerceService(repo)
    product = service.create_product(owner, "p", "Box", 500000, 470000, 2)
    ProductView.model_validate(product_response(product))
    order = service.confirm_order(
        owner, "o", "customer", [(product.id, 1)], PaymentMode.COD
    )
    serialized = OrderView.model_validate(
        asdict(order) | {"total_paisa": order.total_paisa}
    )
    assert serialized.model_dump(mode="json")["payment_status"] == "NOT_REQUIRED"
    approved = service.approve_dispatch(owner, "a", order.id, 1)
    approval = ApprovalView.model_validate(
        asdict(service.get_dispatch_approval(owner, order.id, approved.version))
    )
    assert approval.created_at.tzinfo is not None
    assert service.list_orders(owner, limit=1)[0].id == order.id
    assert service.list_orders(owner, cursor=order.id) == []
    assert service.list_orders(other) == []
    assert service.list_audit(other) == []
    first = service.list_audit(owner, limit=1)
    assert len(first) == 1
    assert service.list_audit(owner, cursor=first[0].id)[0].id != first[0].id
    with pytest.raises(DomainError):
        service.list_orders(owner, limit=101)


@pytest.mark.parametrize(
    "fields",
    [
        {"stock": True},
        {"price_paisa": 1.5},
        {"floor_price_paisa": 999999},
        {"seller_id": "other"},
        {"status": "VERIFIED"},
        {"name": " "},
    ],
)
def test_write_schemas_reject_unsafe_fields(fields: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        ProductCreate.model_validate(
            {
                "name": "Box",
                "price_paisa": 500000,
                "floor_price_paisa": 470000,
                "stock": 2,
            }
            | fields
        )


def test_token_adapter_checks_revocation_and_handles_dependency_failure() -> None:
    firebase_app = object()
    verifier = FirebaseTokenVerifier(firebase_app)
    with patch(
        "firebase_admin.auth.verify_id_token", return_value={"uid": "owner"}
    ) as verify:
        assert verifier.verify("synthetic-token") == "owner"
        verify.assert_called_once_with(
            "synthetic-token", app=firebase_app, check_revoked=True
        )
    with patch(
        "firebase_admin.auth.verify_id_token",
        side_effect=RuntimeError("private-details"),
    ):
        with pytest.raises(DomainError) as caught:
            verifier.verify("synthetic-token")
        assert caught.value.status == 503
        assert "private-details" not in str(caught.value)


def test_missing_auth_and_missing_provider_fail_closed() -> None:
    app = create_app(Settings(app_env="test"))
    request = Request({"type": "http", "app": app})
    with pytest.raises(DomainError) as missing:
        actor("seller-a", request, None)
    assert missing.value.status == 401
    with pytest.raises(DomainError) as unavailable:
        actor(
            "seller-a",
            request,
            HTTPAuthorizationCredentials(
                scheme="Bearer", credentials="synthetic-token"
            ),
        )
    assert unavailable.value.status == 503
