"""One bounded extraction followed by deterministic quotes and explicit confirmation."""

import hashlib
import json
from dataclasses import replace
from datetime import timedelta
from typing import Protocol, runtime_checkable

from api.domain.backend import BusinessSettings
from api.domain.jobs import Job, JobOutcome
from api.domain.messages import Conversation, ConversationReply, Message
from api.domain.models import Actor, DomainError, PaymentMode
from api.domain.sales import (
    QuotedItem,
    SalesItem,
    SalesRequest,
    SalesState,
    confirmation_token,
    rupees,
)
from api.repo.base import UnitOfWork
from api.security.sealed_text import SealedTextVault
from api.services.commerce import CommerceService
from api.services.customers import CustomerService, CustomerView
from api.services.evidence import EvidenceService
from api.services.jobs import NeedsHumanJobError, RetryableJobError
from api.services.messages import MessageService
from api.services.sales_contacts import contact_turn
from api.services.sales_copy import sales_copy
from api.services.sales_pricing import bounded_discount, percent_bps


class SalesExtractor(Protocol):
    def extract(
        self, text: str, catalog: list[dict[str, object]], previous: SalesState
    ) -> SalesRequest: ...


@runtime_checkable
class ContextSalesExtractor(Protocol):
    def extract_with_context(
        self,
        text: str,
        catalog: list[dict[str, object]],
        previous: SalesState,
        context: dict[str, object],
    ) -> SalesRequest: ...


@runtime_checkable
class PhotoSalesExtractor(Protocol):
    def extract_image(
        self,
        image: bytes,
        catalog: list[dict[str, object]],
        photos: list[tuple[str, bytes]],
        previous: SalesState,
    ) -> SalesRequest: ...


class SalesHandler:
    def __init__(
        self,
        messages: MessageService,
        commerce: CommerceService,
        extractor: SalesExtractor,
        *,
        evidence: EvidenceService | None = None,
        customers: CustomerService | None = None,
    ) -> None:
        if messages.repo is not commerce.repo:
            raise ValueError("Sales services must share a repository")
        self.messages, self.commerce, self.extractor = messages, commerce, extractor
        if evidence is not None and evidence.repo is not commerce.repo:
            raise ValueError("Product photos must share the seller repository")
        self.evidence = evidence
        if customers is not None and customers.repo is not commerce.repo:
            raise ValueError("Sales contacts must share the seller repository")
        self.customers = customers

    def ready(self, actor: Actor, job: Job) -> bool:
        """Avoid spending a lease/retry while an earlier turn is still processing."""
        conversation, message = self.messages.load_job_message(actor, job)
        state = SalesState.model_validate_json(conversation.sales_state or "{}")
        if state.processed_sequence >= message.sequence:
            return True
        pending = self.messages._read(
            actor,
            lambda u: u.list_messages(conversation.id, 20, state.processed_sequence),
        )
        first = next((m for m in pending if m.type in {"text", "product_photo"}), None)
        return first is not None and first.id == message.id

    def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome:
        conversation, message = self.messages.load_job_message(actor, job)
        state = SalesState.model_validate_json(conversation.sales_state or "{}")
        if state.processed_sequence >= message.sequence:
            recorded = next(
                (
                    r.order_id
                    for r in conversation.replies
                    if r.source_message_id == message.id and r.order_id
                ),
                None,
            )
            return JobOutcome(result_ref=recorded or conversation.id)
        if conversation.human_takeover:

            def paused(uow: UnitOfWork) -> Conversation:
                current = self.messages._conversation(uow, conversation.id)
                if (
                    current.version != conversation.version
                    or not current.human_takeover
                ):
                    raise RetryableJobError()
                state.processed_sequence = message.sequence
                updated = replace(
                    current,
                    version=current.version + 1,
                    sales_state=state.model_dump_json(),
                )
                uow.put_conversation(updated)
                self.messages._audit(uow, actor, "sales.paused", conversation.id)
                return updated

            self.messages._mutate(
                actor,
                idempotency_key,
                "sales.paused:" + message.id,
                [conversation.version],
                paused,
            )
            return JobOutcome(result_ref=conversation.id)

        def context(uow: UnitOfWork) -> list[dict[str, object]]:
            pending = uow.list_messages(conversation.id, 20, state.processed_sequence)
            next_text = next(
                (m for m in pending if m.type in {"text", "product_photo"}), None
            )
            if next_text is None or next_text.id != message.id:
                raise RetryableJobError()
            products = uow.list_products(21, None)
            if len(products) > 20:
                raise NeedsHumanJobError("sales_catalog_limit")
            return [
                {
                    "product_id": p.id,
                    "name": p.name,
                    "available": p.stock - p.reserved,
                    "unit_price_paisa": p.price_paisa,
                    "floor_price_paisa": p.floor_price_paisa,
                    "photo_evidence_ids": list(p.photo_evidence_ids),
                }
                for p in products
                if not p.archived
            ]

        catalog = self.messages._read(actor, context)
        if message.text.strip().casefold() in {"new order", "naya order", "نیا آرڈر"}:
            return self._reply(
                actor,
                idempotency_key,
                conversation,
                message,
                SalesState(language=state.language, new_order=True),
                sales_copy(state.language, "new_order"),
            )
        if conversation.sales_order_id and not state.new_order:
            return self._reply(
                actor,
                idempotency_key,
                conversation,
                message,
                state,
                sales_copy(
                    state.language, "existing", order=conversation.sales_order_id
                ),
            )
        token = confirmation_token(message.text)
        if token is not None:
            if (
                token != state.quote_id
                or state.expires_at is None
                or state.expires_at <= self.messages.clock.now()
                or not state.items
                or state.payment_mode is None
            ):
                return self._reply(
                    actor,
                    idempotency_key,
                    conversation,
                    message,
                    SalesState(language=state.language, new_order=state.new_order),
                    sales_copy(state.language, "expired"),
                )
            try:
                order = self.commerce.confirm_order(
                    actor,
                    idempotency_key,
                    conversation.customer_id,
                    [(item.product_id, item.quantity) for item in state.items],
                    PaymentMode(state.payment_mode),
                    discount_bps=state.discount_bps,
                    conversation_id=conversation.id,
                    _sales=(conversation.version, message.id),
                )
            except DomainError as exc:
                if exc.code not in {
                    "stale_quote",
                    "insufficient_stock",
                    "price_floor",
                    "not_found",
                    "discount_limit",
                }:
                    raise
                return self._reply(
                    actor,
                    idempotency_key,
                    conversation,
                    message,
                    SalesState(language=state.language, new_order=state.new_order),
                    sales_copy(state.language, "changed"),
                )
            return JobOutcome(result_ref=order.id)
        if message.text.strip().casefold() in {
            "cancel",
            "cancel quote",
            "quote cancel",
        }:
            return self._reply(
                actor,
                idempotency_key,
                conversation,
                message,
                SalesState(language=state.language, new_order=state.new_order),
                sales_copy(state.language, "cancelled"),
            )
        shopping_text = message.text
        contact_only = False
        if self.customers is not None and message.type == "text":
            try:
                turn = contact_turn(message.text)
            except DomainError:
                return self._reply(
                    actor,
                    idempotency_key,
                    conversation,
                    message,
                    state.model_copy(update={"quote_id": None, "expires_at": None}),
                    sales_copy(state.language, "contact"),
                )
            if turn.fields:
                vault = SealedTextVault(self.customers.vault.fernet)
                draft = (
                    json.loads(
                        vault.open(
                            actor.seller_id,
                            conversation.id,
                            "checkout-contact",
                            state.contact_draft,
                        )
                    )
                    if state.contact_draft
                    else {}
                )
                if not isinstance(draft, dict) or any(
                    k not in {"name", "phone", "address"} or not isinstance(v, str)
                    for k, v in draft.items()
                ):
                    raise DomainError(
                        "invalid_storage", "Contact draft requires review", 503
                    )
                draft.update(turn.fields)
                state.contact_draft = vault.seal(
                    actor.seller_id,
                    conversation.id,
                    "checkout-contact",
                    json.dumps(draft, ensure_ascii=False),
                )
                shopping_text = turn.shopping_text
                contact_only = not shopping_text
        if contact_only:
            request = SalesRequest(
                items=[
                    SalesItem(product_id=item.product_id, quantity=item.quantity)
                    for item in state.items
                ],
                payment_mode=state.payment_mode,
                language=state.language,
                uncertain=not bool(state.items),
            )
        elif message.type == "product_photo":
            if (
                self.evidence is None
                or not isinstance(self.extractor, PhotoSalesExtractor)
                or message.evidence_id is None
            ):
                raise NeedsHumanJobError("sales_photo_unavailable")
            photos: list[tuple[str, bytes]] = []
            photo_refs: list[tuple[str, str]] = []
            for catalog_product in catalog:
                ids = catalog_product["photo_evidence_ids"]
                if not isinstance(ids, list):
                    raise NeedsHumanJobError("sales_response_invalid")
                if ids:
                    photo_refs.append((str(catalog_product["product_id"]), str(ids[0])))
            if len(photo_refs) > 8:
                raise NeedsHumanJobError("sales_photo_catalog_limit")
            for pid, eid in photo_refs:
                photos.append((pid, self.evidence.get_content(actor, eid)))
                if sum(len(image) for _, image in photos) > 4_194_304:
                    raise NeedsHumanJobError("sales_photo_catalog_limit")
            request = self.extractor.extract_image(
                self.evidence.get_content(actor, message.evidence_id),
                catalog,
                photos,
                state,
            )
            if not isinstance(request, SalesRequest):
                raise NeedsHumanJobError("sales_response_invalid")
            # An image alone supplies identity only; it cannot assert quantity or payment mode.
            request = request.model_copy(
                update={
                    "items": [
                        item.model_copy(update={"quantity": 0})
                        for item in request.items
                    ],
                    "payment_mode": None,
                    "negotiation": False,
                    "discount_percent": None,
                }
            )
        else:
            if self.customers is not None and isinstance(
                self.extractor, ContextSalesExtractor
            ):
                request = self.extractor.extract_with_context(
                    shopping_text,
                    catalog,
                    state,
                    self._customer_context(actor, conversation.customer_id, catalog),
                )
            else:
                request = self.extractor.extract(shopping_text, catalog, state)
        if not isinstance(request, SalesRequest):
            raise NeedsHumanJobError("sales_response_invalid")
        if request.handoff_reason is not None or (
            request.uncertain and state.clarification_count >= 1
        ):
            reason = request.handoff_reason or "uncertain"
            return self._reply(
                actor,
                idempotency_key,
                conversation,
                message,
                state.model_copy(
                    update={
                        "quote_id": None,
                        "expires_at": None,
                        "language": request.language,
                    }
                ),
                sales_copy(request.language, "handoff"),
                handoff_reason=reason,
            )
        allowed = {str(p["product_id"]): p for p in catalog}
        if request.intent == "delivery_info":
            return self._reply(
                actor,
                idempotency_key,
                conversation,
                message,
                state,
                sales_copy(request.language, "delivery_info"),
            )
        if request.intent in {"product_info", "catalog"} and not request.uncertain:
            if any(item.product_id not in allowed for item in request.items):
                raise NeedsHumanJobError("sales_response_invalid")
            selected = (
                [allowed[item.product_id] for item in request.items]
                if request.items
                else catalog[:10]
            )
            lines = "; ".join(
                f"{p['name']}: Rs {rupees(int(str(p['unit_price_paisa'])))}; {p['available']}"
                for p in selected
            )
            return self._reply(
                actor,
                idempotency_key,
                conversation,
                message,
                state,
                sales_copy(request.language, "product_info", lines=lines),
            )
        if request.uncertain or not request.items:
            names = (
                ", ".join(str(p["name"]) for p in catalog[:10])
                or "No products available"
            )
            return self._reply(
                actor,
                idempotency_key,
                conversation,
                message,
                SalesState(
                    language=request.language,
                    new_order=state.new_order,
                    contact_draft=state.contact_draft,
                    clarification_count=min(3, state.clarification_count + 1),
                ),
                sales_copy(request.language, "clarify", catalog=names),
            )
        policy = self.commerce._read(
            actor,
            lambda u: (
                (u.get_business_settings() or BusinessSettings()).max_discount_bps
            ),
        )
        try:
            requested = (
                percent_bps(request.discount_percent)
                if request.discount_percent is not None
                else policy
                if request.negotiation
                else state.discount_bps
            )
        except DomainError as exc:
            raise NeedsHumanJobError("sales_response_invalid") from exc
        selected_prices = [
            (
                int(str(allowed[item.product_id]["unit_price_paisa"])),
                int(str(allowed[item.product_id]["floor_price_paisa"])),
            )
            for item in request.items
            if item.product_id in allowed
        ]
        discount = (
            bounded_discount(selected_prices, policy, requested)
            if selected_prices
            else 0
        )
        items: list[QuotedItem] = []
        seen: set[str] = set()
        for item in request.items:
            product = allowed.get(item.product_id)
            if product is None or item.product_id in seen:
                raise NeedsHumanJobError("sales_response_invalid")
            seen.add(item.product_id)
            if item.quantity > int(str(product["available"])):
                return self._reply(
                    actor,
                    idempotency_key,
                    conversation,
                    message,
                    SalesState(language=request.language, new_order=state.new_order),
                    sales_copy(request.language, "stock"),
                )
            items.append(
                QuotedItem(
                    product_id=item.product_id,
                    quantity=item.quantity,
                    unit_price_paisa=(
                        int(str(product["unit_price_paisa"])) * (10000 - discount)
                        + 9999
                    )
                    // 10000,
                    catalog_price_paisa=int(str(product["unit_price_paisa"])),
                )
            )
        next_state = SalesState(
            items=items,
            payment_mode=request.payment_mode,
            language=request.language,
            discount_bps=discount,
            new_order=state.new_order,
            contact_draft=state.contact_draft,
        )
        if any(item.quantity == 0 for item in items) or request.payment_mode is None:
            return self._reply(
                actor,
                idempotency_key,
                conversation,
                message,
                next_state,
                sales_copy(request.language, "slots"),
            )
        total = sum(item.quantity * item.unit_price_paisa for item in items)
        if self.customers is not None:
            profile_version = self._delivery_profile(
                actor, idempotency_key, conversation, message, next_state
            )
            if profile_version is None:
                return self._reply(
                    actor,
                    idempotency_key,
                    conversation,
                    message,
                    next_state,
                    sales_copy(request.language, "contact"),
                )
            next_state.profile_version = profile_version
            next_state.contact_draft = None
        if total > 9_007_199_254_740_991:
            raise NeedsHumanJobError("sales_response_invalid")
        next_state.quote_id = hashlib.sha256(
            (conversation.id + ":" + message.id).encode()
        ).hexdigest()[:12]
        next_state.expires_at = self.messages.clock.now() + timedelta(minutes=10)
        lines = "; ".join(
            f"{item.quantity} x {allowed[item.product_id]['name']} @ Rs {rupees(item.unit_price_paisa)}"
            for item in items
        )
        reply = sales_copy(
            request.language,
            "quote",
            lines=lines,
            total=rupees(total),
            mode=request.payment_mode,
            discount=f"{discount // 100}.{discount % 100:02d}",
            token=next_state.quote_id,
        )
        return self._reply(
            actor, idempotency_key, conversation, message, next_state, reply
        )

    def _customer_context(
        self, actor: Actor, customer_id: str, catalog: list[dict[str, object]]
    ) -> dict[str, object]:
        assert self.customers is not None
        try:
            preferences = self.customers.get(actor, customer_id).preferences
        except DomainError as exc:
            if exc.code != "not_found":
                raise
            preferences = ""
        orders = self.commerce._read(
            actor, lambda uow: uow.list_customer_orders(customer_id, 20)
        )
        allowed = {str(product["product_id"]) for product in catalog}
        active = [
            order
            for order in orders
            if order.status.value not in {"CANCELLED", "EXPIRED"}
        ]
        active.sort(
            key=lambda order: (
                order.confirmed_at.isoformat() if order.confirmed_at else "",
                order.id,
            ),
            reverse=True,
        )
        return {
            "preferences": preferences,
            "past_orders": [
                {
                    "items": [
                        {"product_id": item.product_id, "quantity": item.quantity}
                        for item in order.items
                        if item.product_id in allowed
                    ][:5]
                }
                for order in active[:3]
            ],
            "history_complete": len(orders) < 20
            and len(active) <= 3
            and all(
                len(order.items) <= 5
                and all(item.product_id in allowed for item in order.items)
                for order in active
            ),
            "payment_review_needed": any(
                order.payment_status.value == "CONFLICT" for order in orders
            ),
            "risk_notes": [
                code
                for code, present in (
                    (
                        "unresolved_payment_conflict",
                        any(
                            order.payment_status.value == "CONFLICT" for order in orders
                        ),
                    ),
                    (
                        "held_order_requires_review",
                        any(order.status.value == "HELD" for order in orders),
                    ),
                )
                if present
            ],
        }

    def _delivery_profile(
        self,
        actor: Actor,
        key: str,
        conversation: Conversation,
        message: Message,
        state: SalesState,
    ) -> int | None:
        customers = self.customers
        assert customers is not None
        try:
            profile = customers.get(actor, conversation.customer_id)
        except DomainError as exc:
            if exc.code != "not_found":
                raise
            profile = CustomerView(
                conversation.customer_id, "", "", "", "", state.language, 0
            )
        fields = {
            "name": profile.name,
            "phone": profile.phone,
            "address": profile.address,
        }
        if state.contact_draft:
            vault = SealedTextVault(customers.vault.fernet)
            draft = json.loads(
                vault.open(
                    actor.seller_id,
                    conversation.id,
                    "checkout-contact",
                    state.contact_draft,
                )
            )
            if not isinstance(draft, dict) or any(
                k not in fields or not isinstance(v, str) for k, v in draft.items()
            ):
                raise DomainError(
                    "invalid_storage", "Checkout contact draft requires review", 503
                )
            fields.update(draft)
        if not all(value.strip() for value in fields.values()):
            return None
        if (
            fields
            != {
                "name": profile.name,
                "phone": profile.phone,
                "address": profile.address,
            }
            or profile.version == 0
        ):
            record = customers.upsert(
                actor,
                hashlib.sha256((key + ":contact").encode()).hexdigest(),
                conversation.customer_id,
                profile.version,
                fields["name"],
                fields["phone"],
                fields["address"],
                profile.preferences,
                state.language,
                _conversation_binding=(
                    conversation.id,
                    conversation.version,
                    message.id,
                ),
            )
            return record.version
        return profile.version

    def _reply(
        self,
        actor: Actor,
        key: str,
        conversation: Conversation,
        message: Message,
        state: SalesState,
        reply: str,
        *,
        handoff_reason: str | None = None,
    ) -> JobOutcome:
        state.processed_sequence = message.sequence

        def change(uow: UnitOfWork) -> Conversation:
            current = self.messages._conversation(uow, conversation.id)
            if current.version != conversation.version or current.human_takeover:
                raise RetryableJobError()
            updated = replace(
                current,
                version=current.version + 1,
                sales_state=state.model_dump_json(),
                sales_reply=reply,
                human_takeover=handoff_reason is not None,
                handoff_reason=handoff_reason,
                replies=(
                    *current.replies,
                    ConversationReply(
                        message.id,
                        reply,
                        "agent",
                        self.messages.clock.now(),
                        message.id,
                    ),
                ),
            )
            uow.put_conversation(updated)
            self.messages._audit(
                uow,
                actor,
                "sales.handed_off" if handoff_reason is not None else "sales.replied",
                conversation.id,
            )
            return updated

        self.messages._mutate(
            actor,
            key,
            "sales.reply:" + message.id,
            [conversation.version, state.model_dump_json(), reply],
            change,
        )
        from api.domain.jobs import JobStatus

        return JobOutcome(
            JobStatus.WAITING_HUMAN
            if handoff_reason is not None
            else JobStatus.SUCCEEDED,
            conversation.id,
        )
