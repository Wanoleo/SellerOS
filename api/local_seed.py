"""Non-destructive synthetic local fixtures; never a public registration endpoint."""

import json
from datetime import UTC, datetime

from firebase_admin import auth  # type: ignore[import-untyped]  # Untyped SDK

from api.bootstrap import create_emulator_app
from api.domain.models import Actor, DomainError, PaymentMode, Role
from api.services.messages import MessageService
from api.services.payments import PaymentService
from api.settings import Settings

SELLER_ID = "demo-bakery"
# Public emulator-only fixture credentials. No real-user account or email is used.
SYNTHETIC_PASSWORD = "synthetic-emulator-only-password"
ACCOUNTS = (
    ("demo-owner", "owner@selleros.example.invalid", Role.OWNER),
    ("demo-staff", "staff@selleros.example.invalid", Role.STAFF),
)


def seed_local_demo(settings: Settings | None = None) -> dict[str, str]:
    app = create_emulator_app(settings)
    try:
        firebase_app = app.state.firebase_app
        payments: PaymentService = app.state.commerce
        root = app.state.commerce.repo.client.collection("sellers").document(SELLER_ID)
        for uid, email, role in ACCOUNTS:
            try:
                user = auth.get_user(uid, app=firebase_app)
            except auth.UserNotFoundError:
                user = auth.create_user(
                    uid=uid,
                    email=email,
                    password=SYNTHETIC_PASSWORD,
                    email_verified=True,
                    app=firebase_app,
                )
            if user.email != email:
                raise DomainError(
                    "seed_conflict",
                    "Existing fixture user differs; no account overwritten",
                    409,
                )
            member = root.collection("members").document(uid)
            snapshot = member.get()
            if snapshot.exists:
                if (snapshot.to_dict() or {}).get("role") != role.value:
                    raise DomainError(
                        "seed_conflict",
                        "Existing fixture membership differs; no role overwritten",
                        409,
                    )
            else:
                now = datetime.now(UTC)
                member.create(
                    {
                        "role": role.value,
                        "schema_version": 1,
                        "version": 1,
                        "created_at": now,
                        "updated_at": now,
                    }
                )
        owner = Actor("demo-owner", SELLER_ID, Role.OWNER)
        product = payments.create_product(
            owner, "seed-chocolate-box", "Synthetic Chocolate Box", 500000, 470000, 10
        )
        order = payments.confirm_order(
            owner,
            "seed-pending-order",
            "demo-customer",
            [(product.id, 1)],
            PaymentMode.PREPAID,
        )
        messages: MessageService = app.state.messages
        conversation = messages.open_simulated_conversation(
            owner, "seed-conversation", "demo-conversation", "demo-customer"
        )
        return {
            "project_id": app.state.settings.firebase_project_id,
            "seller_id": SELLER_ID,
            "owner_email": ACCOUNTS[0][1],
            "staff_email": ACCOUNTS[1][1],
            "synthetic_password": SYNTHETIC_PASSWORD,
            "product_id": product.id,
            "order_id": order.id,
            "conversation_id": conversation.id,
        }
    finally:
        app.state.close_resources()


if __name__ == "__main__":
    print(json.dumps(seed_local_demo(), indent=2))
