import json
import re
from collections.abc import Callable
from dataclasses import replace
from datetime import timedelta
from hashlib import sha256
from typing import cast
from uuid import uuid4

from api.adapters.courier import CourierAdapter, SimulatedCourier
from api.domain.backend import BusinessSettings
from api.domain.evidence import object_key
from api.domain.models import (
    Actor,
    Approval,
    AuditEvent,
    AuditInput,
    AuditOutput,
    DomainError,
    Order,
    OrderItem,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    Product,
    StatementImport,
    StatementRow,
    identifier,
    integer,
)
from api.domain.reservations import ReservationSettings, expiry_eligible, utc
from api.domain.state import can_dispatch, check_order_transition, payment_ready
from api.interfaces import Clock, IdGenerator, RandomIdGenerator, SystemClock
from api.repo.base import Repository, UnitOfWork
from api.security.context import input_hash, mutation_id, request_id
from api.services.execution import check_execution, current_fence
from api.services.graph_events import (
    ORDER_ACTIONS,
    record_order_event,
    record_statement_row,
)
from api.services.statement_csv import parse_csv, reference_digest


class CommerceService:
    def __init__(
        self,
        repo: Repository,
        clock: Clock | None = None,
        ids: IdGenerator | None = None,
        *,
        demo_enabled: bool = False,
        reference_key: bytes | None = None,
        simulation_sellers: frozenset[str] = frozenset(),
    ) -> None:
        self.repo = repo
        self.clock = clock or SystemClock()
        self.ids = ids or RandomIdGenerator()
        self.demo_enabled = demo_enabled
        self.simulation_sellers = frozenset(
            identifier(seller) for seller in simulation_sellers
        )
        self.reference_key = reference_key
        self.statement_scheduler: (
            Callable[[UnitOfWork, Actor, tuple[str, ...]], None] | None
        ) = None

    @staticmethod
    def _check_role(actor: Actor, role: object, owner_only: bool = False) -> None:
        if role is None:
            raise DomainError("not_found", "Seller not found", 404)
        if role != actor.role or (owner_only and role != "owner"):
            raise DomainError("forbidden", "Insufficient permissions", 403)

    def authorize(self, actor: Actor, *, owner_only: bool = False) -> None:
        self._check_role(
            actor, self.repo.member_role(actor.seller_id, actor.uid), owner_only
        )

    @staticmethod
    def require_human() -> None:
        if current_fence.get() is not None:
            raise DomainError("human_required", "Human approval is required", 403)

    def require_simulation(self, actor: Actor) -> None:
        if not self.demo_enabled and actor.seller_id not in self.simulation_sellers:
            raise DomainError(
                "simulation_disabled",
                "Workflow simulation is disabled for this seller",
                403,
            )

    def _read[T](self, actor: Actor, work: Callable[[UnitOfWork], T]) -> T:
        def read(uow: UnitOfWork) -> T:
            self._check_role(actor, uow.member_role(actor.uid))
            return work(uow)

        return self.repo.run(actor.seller_id, read)

    def _audit(self, uow: UnitOfWork, actor: Actor, action: str, target: str) -> None:
        fence = current_fence.get()
        run_id = (
            fence.job_id
            if fence is not None
            else target
            if action.startswith("job.")
            else None
        )
        event = AuditEvent(
            self.ids.new_id(),
            actor.uid,
            action,
            target,
            self.clock.now(),
            correlation_id=self._correlation(uow, run_id),
            request_id=request_id.get(),
            run_id=run_id,
            input_hash=input_hash.get(),
            input_summary=AuditInput(
                actor.role.value, "agent" if fence else "human", input_hash.get()
            ),
            output_summary=AuditOutput("record"),
        )
        # Include this action's derived graph facts in its state hashes. The graph
        # points to the event ID, never its hashes, so there is no hash cycle.
        record_order_event(uow, event)
        if action in ORDER_ACTIONS:
            order = uow.get_order(target)
            if order is not None:
                event = replace(
                    event,
                    output_summary=AuditOutput(
                        "order",
                        order.version,
                        order.status.value,
                        order.payment_status.value,
                    ),
                )
        elif action.startswith("product."):
            product = uow.get_product(target)
            if product is not None:
                event = replace(
                    event, output_summary=AuditOutput("product", product.version)
                )
        elif action.startswith("job."):
            job = uow.get_job(target)
            if job is not None:
                event = replace(
                    event,
                    output_summary=AuditOutput(
                        "job", job.version, job_status=job.status.value
                    ),
                )
        before_hash, after_hash = uow.audit_hashes()
        uow.append_audit(replace(event, before_hash=before_hash, after_hash=after_hash))

    @staticmethod
    def _correlation(uow: UnitOfWork, run_id: str | None = None) -> str:
        fence = current_fence.get()
        run = run_id or (fence.job_id if fence is not None else None)
        job = uow.get_job(run) if run is not None else None
        return (
            (job.correlation_id if job is not None else None)
            or request_id.get()
            or mutation_id.get()
            or uuid4().hex
        )

    def _mutate[T](
        self,
        actor: Actor,
        key: str,
        operation: str,
        payload: object,
        change: Callable[[UnitOfWork], T],
        *,
        owner_only: bool = False,
    ) -> T:
        identifier(key)
        digest = sha256(
            json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
        ).hexdigest()
        identity = sha256(json.dumps([actor.uid, operation, key]).encode()).hexdigest()

        def mutate(uow: UnitOfWork) -> T:
            self._check_role(actor, uow.member_role(actor.uid), owner_only)
            check_execution(actor, uow, self.clock.now())
            previous = uow.get_replay(identity)
            if previous is not None:
                if previous[0] != digest:
                    raise DomainError(
                        "idempotency_conflict", "Key reused with different request"
                    )
                return cast(T, previous[1])
            result = change(uow)
            check_execution(actor, uow, self.clock.now())
            uow.put_replay(identity, digest, result)
            return result

        context = mutation_id.set(mutation_id.get() or uuid4().hex)
        input_context = input_hash.set(
            sha256(
                json.dumps(
                    [actor.seller_id, actor.uid, operation, digest],
                    separators=(",", ":"),
                ).encode()
            ).hexdigest()
        )
        try:
            return self.repo.run(actor.seller_id, mutate)
        finally:
            input_hash.reset(input_context)
            mutation_id.reset(context)

    @staticmethod
    def _order(uow: UnitOfWork, oid: str, expected_version: int | None = None) -> Order:
        order = uow.get_order(identifier(oid))
        if order is None:
            raise DomainError("not_found", "Order not found", 404)
        if expected_version is not None:
            integer(expected_version, minimum=1)
            if order.version != expected_version:
                raise DomainError(
                    "stale_version", "Order changed; refresh before retrying"
                )
        return order

    @staticmethod
    def _page(limit: int, cursor: str | None) -> None:
        integer(limit, minimum=1)
        if limit > 100:
            raise DomainError("invalid_limit", "Limit must be at most 100", 422)
        if cursor is not None:
            identifier(cursor)

    def create_product(
        self,
        actor: Actor,
        key: str,
        name: str,
        price_paisa: int,
        floor_price_paisa: int,
        stock: int,
        low_stock_threshold: int = 3,
        unit_cost_paisa: int | None = None,
        photo_evidence_ids: list[str] | None = None,
        variant_of: str | None = None,
        variant_attributes: dict[str, str] | None = None,
    ) -> Product:
        integer(low_stock_threshold)

        def change(uow: UnitOfWork) -> Product:
            self._catalog_links(uow, actor, photo_evidence_ids or [], variant_of)
            product = Product(
                self.ids.new_id(),
                name,
                price_paisa,
                floor_price_paisa,
                stock,
                low_stock_threshold=low_stock_threshold,
                unit_cost_paisa=unit_cost_paisa,
                photo_evidence_ids=tuple(photo_evidence_ids or []),
                variant_of=variant_of,
                variant_attributes=tuple(sorted((variant_attributes or {}).items())),
            )
            if uow.get_product(product.id) is not None:
                raise DomainError(
                    "id_collision", "Generated product identifier already exists"
                )
            uow.put_product(product)
            self._audit(uow, actor, "product.created", product.id)
            return product

        # Preserve hashes for requests accepted before threshold support existed.
        payload: list[object] = [name, price_paisa, floor_price_paisa, stock]
        if low_stock_threshold != 3:
            payload.append({"low_stock_threshold": low_stock_threshold})
        if unit_cost_paisa is not None:
            payload.append({"unit_cost_paisa": unit_cost_paisa})
        if photo_evidence_ids or variant_of or variant_attributes:
            payload.append(
                [photo_evidence_ids or [], variant_of, variant_attributes or {}]
            )
        return self._mutate(
            actor,
            key,
            "products.create",
            payload,
            change,
            owner_only=True,
        )

    @staticmethod
    def _product(
        uow: UnitOfWork, pid: str, expected_version: int | None = None
    ) -> Product:
        product = uow.get_product(identifier(pid))
        if product is None:
            raise DomainError("not_found", "Product not found", 404)
        if expected_version is not None:
            integer(expected_version, minimum=1)
            if product.version != expected_version:
                raise DomainError(
                    "stale_version", "Product changed; refresh before retrying", 409
                )
        return product

    @staticmethod
    def _catalog_links(
        uow: UnitOfWork, actor: Actor, photos: list[str], parent_id: str | None
    ) -> None:
        if parent_id is not None:
            parent = uow.get_product(identifier(parent_id))
            if parent is None or parent.archived or parent.variant_of is not None:
                raise DomainError(
                    "invalid_variant", "Active base product required", 422
                )
        for eid in photos:
            image = uow.get_evidence(identifier(eid))
            if (
                image is None
                or image.status != "ready"
                or image.file_ref != object_key(actor.seller_id, eid)
            ):
                raise DomainError(
                    "invalid_photos", "Ready seller-scoped product photos required", 422
                )

    def get_product(self, actor: Actor, pid: str) -> Product:
        return self._read(actor, lambda uow: self._product(uow, pid))

    def update_product(
        self,
        actor: Actor,
        key: str,
        pid: str,
        expected_version: int,
        name: str,
        price_paisa: int,
        floor_price_paisa: int,
        stock: int,
        low_stock_threshold: int = 3,
        *,
        archived: bool = False,
        unit_cost_paisa: int | None = None,
        photo_evidence_ids: list[str] | None = None,
        variant_of: str | None = None,
        variant_attributes: dict[str, str] | None = None,
    ) -> Product:
        self.require_human()

        def change(uow: UnitOfWork) -> Product:
            old = self._product(uow, pid, expected_version)
            if old.variant_of != variant_of:
                raise DomainError(
                    "immutable_variant", "Product parent cannot be changed", 409
                )
            self._catalog_links(uow, actor, photo_evidence_ids or [], variant_of)
            if archived and old.reserved:
                raise DomainError(
                    "reservation_exists",
                    "Reserved stock must be released before archiving",
                    409,
                )
            updated = replace(
                old,
                name=name,
                price_paisa=price_paisa,
                floor_price_paisa=floor_price_paisa,
                stock=stock,
                low_stock_threshold=low_stock_threshold,
                archived=archived,
                unit_cost_paisa=unit_cost_paisa,
                photo_evidence_ids=tuple(photo_evidence_ids or []),
                variant_attributes=tuple(sorted((variant_attributes or {}).items())),
                version=old.version + 1,
            )
            uow.put_product(updated)
            action = (
                "product.archived"
                if updated.archived and not old.archived
                else "product.restored"
                if old.archived and not updated.archived
                else "product.updated"
            )
            self._audit(uow, actor, action, pid)
            return updated

        return self._mutate(
            actor,
            key,
            "products.update:" + pid,
            [
                expected_version,
                name,
                price_paisa,
                floor_price_paisa,
                stock,
                low_stock_threshold,
                archived,
                *(
                    [{"unit_cost_paisa": unit_cost_paisa}]
                    if unit_cost_paisa is not None
                    else []
                ),
                *(
                    [[photo_evidence_ids or [], variant_of, variant_attributes or {}]]
                    if photo_evidence_ids or variant_of or variant_attributes
                    else []
                ),
            ],
            change,
            owner_only=True,
        )

    def archive_product(
        self, actor: Actor, key: str, pid: str, expected_version: int
    ) -> Product:
        self.require_human()

        def change(uow: UnitOfWork) -> Product:
            old = self._product(uow, pid, expected_version)
            if old.reserved:
                raise DomainError(
                    "reservation_exists",
                    "Reserved stock must be released before archiving",
                    409,
                )
            if old.archived:
                return old
            archived = replace(old, archived=True, version=old.version + 1)
            uow.put_product(archived)
            self._audit(uow, actor, "product.archived", pid)
            return archived

        return self._mutate(
            actor,
            key,
            "products.archive:" + pid,
            [expected_version],
            change,
            owner_only=True,
        )

    def list_products(
        self, actor: Actor, *, limit: int = 50, cursor: str | None = None
    ) -> list[Product]:
        self._page(limit, cursor)
        return self._read(actor, lambda uow: uow.list_products(limit, cursor))

    def get_order(self, actor: Actor, oid: str) -> Order:
        return self._read(actor, lambda uow: self._order(uow, oid))

    def list_orders(
        self, actor: Actor, *, limit: int = 50, cursor: str | None = None
    ) -> list[Order]:
        self._page(limit, cursor)
        return self._read(actor, lambda uow: uow.list_orders(limit, cursor))

    def list_audit(
        self,
        actor: Actor,
        *,
        limit: int = 50,
        cursor: str | None = None,
        action: str | None = None,
        actor_id: str | None = None,
        target_id: str | None = None,
    ) -> list[AuditEvent]:
        self._page(limit, cursor)
        if action is not None and (
            not isinstance(action, str)
            or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_.-]{0,127}", action)
        ):
            raise DomainError("invalid_filter", "Use an exact audit action", 422)
        for value in (actor_id, target_id):
            if value is not None:
                identifier(value)
        return self._read(
            actor,
            lambda uow: uow.list_audit(
                limit, cursor, action=action, actor_id=actor_id, target_id=target_id
            ),
        )

    def get_dispatch_approval(
        self, actor: Actor, oid: str, order_version: int
    ) -> Approval:
        def read(uow: UnitOfWork) -> Approval:
            self._order(uow, oid)
            approval = uow.find_approval(oid, order_version)
            if approval is None:
                raise DomainError("not_found", "Approval not found", 404)
            return approval

        return self._read(actor, read)

    def confirm_order(
        self,
        actor: Actor,
        key: str,
        customer_id: str,
        items: list[tuple[str, int]],
        payment_mode: PaymentMode,
        *,
        conversation_id: str | None = None,
        discount_bps: int = 0,
        _sales: tuple[int, str] | None = None,
    ) -> Order:
        def change(uow: UnitOfWork) -> Order:
            from api.domain.jobs import JobKind
            from api.domain.sales import SalesState, confirmation_token

            fence = current_fence.get()
            sales_conversation = None
            sales_state = None
            sales_message = None
            if _sales is not None:
                if fence is None or conversation_id is None:
                    raise DomainError(
                        "job_required",
                        "Sales confirmation requires its worker fence",
                        403,
                    )
                bound_job = uow.get_job(fence.job_id)
                sales_conversation = uow.get_conversation(conversation_id)
                sales_message = uow.get_message(conversation_id, _sales[1])
                if (
                    bound_job is None
                    or bound_job.kind != JobKind.SALES_MESSAGE
                    or bound_job.target_id != _sales[1]
                    or sales_conversation is None
                    or sales_message is None
                    or sales_message.run_id != fence.job_id
                    or sales_message.type != "text"
                ):
                    raise DomainError(
                        "job_fenced", "Sales confirmation binding changed", 409
                    )
                if sales_conversation.version != _sales[0]:
                    raise DomainError(
                        "sales_context_changed", "Sales context changed", 409
                    )
                if sales_conversation.human_takeover:
                    raise DomainError(
                        "sales_context_changed",
                        "Seller controls this conversation",
                        409,
                    )
                sales_state = SalesState.model_validate_json(
                    sales_conversation.sales_state or "{}"
                )
                if sales_state.profile_version is not None:
                    customer_profile = uow.get_customer(customer_id)
                    if (
                        customer_profile is None
                        or customer_profile.version != sales_state.profile_version
                    ):
                        raise DomainError(
                            "stale_quote",
                            "Delivery profile changed; request a fresh quote",
                            409,
                        )
                if (
                    (
                        sales_conversation.sales_order_id is not None
                        and not sales_state.new_order
                    )
                    or sales_conversation.customer_id != customer_id
                    or discount_bps != sales_state.discount_bps
                    or sales_message.sequence <= sales_state.processed_sequence
                    or not sales_state.quote_id
                    or (
                        sales_message.confirmed_quote
                        if sales_message.private_text_sealed is not None
                        else confirmation_token(sales_message.text)
                    )
                    != sales_state.quote_id
                    or sales_state.expires_at is None
                    or sales_state.expires_at <= self.clock.now()
                    or sales_state.payment_mode != payment_mode.value
                    or items
                    != [(line.product_id, line.quantity) for line in sales_state.items]
                    or not items
                ):
                    raise DomainError(
                        "stale_quote",
                        "Explicit current quote confirmation required",
                        409,
                    )
            elif fence is not None:
                bound_job = uow.get_job(fence.job_id)
                if bound_job is not None and bound_job.kind == JobKind.SALES_MESSAGE:
                    raise DomainError(
                        "confirmation_required",
                        "Sales orders require exact quote confirmation",
                        403,
                    )
            integer(discount_bps)
            business = uow.get_business_settings() or BusinessSettings()
            if discount_bps > business.max_discount_bps:
                raise DomainError(
                    "discount_limit", "Discount exceeds seller policy", 422
                )
            if conversation_id is not None:
                conversation = uow.get_conversation(identifier(conversation_id))
                if conversation is None or conversation.customer_id != customer_id:
                    raise DomainError(
                        "not_found", "Customer conversation not found", 404
                    )
            policy = uow.get_reservation_settings() or ReservationSettings()
            now = self.clock.now()
            utc(now)
            lines = []
            for pid, quantity in items:
                integer(quantity, minimum=1)
                product = uow.get_product(identifier(pid))
                if product is None or product.archived:
                    raise DomainError("not_found", "Product not found", 404)
                if sales_state is not None and product.price_paisa != next(
                    line.catalog_price_paisa
                    if line.catalog_price_paisa is not None
                    else line.unit_price_paisa
                    for line in sales_state.items
                    if line.product_id == pid
                ):
                    raise DomainError(
                        "stale_quote", "Catalog price changed; request a new quote", 409
                    )
                if product.variant_of is not None:
                    parent = uow.get_product(product.variant_of)
                    if parent is None or parent.archived:
                        raise DomainError(
                            "not_found", "Variant parent is unavailable", 404
                        )
                if product.stock - product.reserved < quantity:
                    raise DomainError(
                        "insufficient_stock", "Insufficient available stock"
                    )
                unit_price = (
                    product.price_paisa * (10000 - discount_bps) + 9999
                ) // 10000
                if unit_price < product.floor_price_paisa:
                    raise DomainError(
                        "price_floor", "Quote is below the product floor", 422
                    )
                if sales_state is not None and unit_price != next(
                    line.unit_price_paisa
                    for line in sales_state.items
                    if line.product_id == pid
                ):
                    raise DomainError(
                        "stale_quote", "Offered price changed; request a new quote", 409
                    )
                lines.append(
                    OrderItem(pid, quantity, unit_price, product.unit_cost_paisa)
                )
                uow.put_product(
                    replace(
                        product,
                        reserved=product.reserved + quantity,
                        version=product.version + 1,
                    )
                )
            order = Order(
                self.ids.new_id(),
                customer_id,
                tuple(lines),
                payment_mode,
                PaymentStatus.NOT_REQUIRED
                if payment_mode == PaymentMode.COD
                else PaymentStatus.AWAITING,
                status=OrderStatus.READY_FOR_APPROVAL
                if payment_mode == PaymentMode.COD
                else OrderStatus.CONFIRMED,
                confirmed_at=now,
                reservation_expires_at=now
                + timedelta(seconds=policy.reservation_ttl_seconds)
                if policy.reservation_ttl_seconds is not None
                and payment_mode == PaymentMode.PREPAID
                else None,
            )
            if uow.get_order(order.id) is not None:
                raise DomainError(
                    "id_collision", "Generated order identifier already exists"
                )
            uow.put_order(order)
            if (
                sales_conversation is not None
                and sales_state is not None
                and sales_message is not None
            ):
                sales_state.processed_sequence = sales_message.sequence
                sales_state.quote_id = None
                sales_state.new_order = False
                sales_state.expires_at = None
                from api.domain.messages import ConversationReply
                from api.services.sales_copy import sales_copy

                reply_text = sales_copy(sales_state.language, "order", order=order.id)

                uow.put_conversation(
                    replace(
                        sales_conversation,
                        version=sales_conversation.version + 1,
                        sales_state=sales_state.model_dump_json(),
                        sales_order_id=order.id,
                        sales_reply=reply_text,
                        replies=(
                            *sales_conversation.replies,
                            ConversationReply(
                                sales_message.id,
                                reply_text,
                                "agent",
                                self.clock.now(),
                                sales_message.id,
                                order.id,
                            ),
                        ),
                    )
                )
                self._audit(uow, actor, "sales.order_recorded", order.id)
            if conversation_id is not None:
                from api.services.graph_events import record_order_conversation

                record_order_conversation(uow, order, conversation_id, self.clock.now())
            self._audit(uow, actor, "order.confirmed", order.id)
            return order

        payload: list[object] = [customer_id, items, payment_mode]
        if conversation_id is not None or discount_bps:
            payload += [conversation_id, discount_bps]
        if _sales is not None:
            payload.extend(_sales)
        return self._mutate(actor, key, "orders.confirm", payload, change)

    def link_order_conversation(
        self,
        actor: Actor,
        key: str,
        oid: str,
        expected_version: int,
        cid: str,
    ) -> Order:
        """Human-attested provenance only; do not invent a chat or alter approval state."""
        self.require_human()
        identifier(cid)

        def change(uow: UnitOfWork) -> Order:
            from api.services.graph_events import record_order_conversation

            order = self._order(uow, oid, expected_version)
            conversation = uow.get_conversation(cid)
            if conversation is None or conversation.customer_id != order.customer_id:
                raise DomainError("not_found", "Customer conversation not found", 404)
            record_order_conversation(uow, order, cid, self.clock.now(), source="human")
            self._audit(uow, actor, "order.conversation_linked", oid)
            return order

        return self._mutate(
            actor, key, "orders.link_conversation", [oid, expected_version, cid], change
        )

    def approve_dispatch(
        self, actor: Actor, key: str, oid: str, expected_version: int
    ) -> Order:
        self.require_human()

        def change(uow: UnitOfWork) -> Order:
            order = self._order(uow, oid, expected_version)
            if not payment_ready(order, uow.payment_state(order)):
                raise DomainError(
                    "payment_required", "Payment evidence and allocation are required"
                )
            policy = uow.get_business_settings() or BusinessSettings()
            if policy.dispatch_approval_role == "owner_only":
                self._check_role(actor, uow.member_role(actor.uid), owner_only=True)
            check_order_transition(order.status, OrderStatus.APPROVED)
            approved = replace(
                order, status=OrderStatus.APPROVED, version=order.version + 1
            )
            uow.put_approval(
                Approval(
                    self.ids.new_id(),
                    oid,
                    actor.uid,
                    order.evidence_version,
                    approved.version,
                    self.clock.now(),
                )
            )
            uow.put_order(approved)
            self._audit(uow, actor, "dispatch.approved", oid)
            return approved

        return self._mutate(
            actor, key, "orders.approve:" + oid, [expected_version], change
        )

    def dispatch_simulated(
        self, actor: Actor, key: str, oid: str, expected_version: int
    ) -> Order:
        self.require_simulation(actor)

        def change(uow: UnitOfWork) -> Order:
            order = self._order(uow, oid, expected_version)
            approval = uow.find_approval(oid, order.version)
            state = uow.payment_state(order)
            if approval is not None:
                state.approvals[approval.id] = approval
            if not can_dispatch(order, approval, state):
                raise DomainError(
                    "dispatch_blocked",
                    "Verified payment and current human approval are required",
                )
            policy = uow.get_business_settings() or BusinessSettings()
            if policy.dispatch_approval_role == "owner_only" and (
                approval is None or uow.member_role(approval.approver_uid) != "owner"
            ):
                raise DomainError(
                    "owner_approval_required", "Current owner approval is required", 403
                )
            for item in order.items:
                product = uow.get_product(item.product_id)
                if (
                    product is None
                    or product.reserved < item.quantity
                    or product.stock < item.quantity
                ):
                    raise DomainError(
                        "invalid_reservation", "Stock reservation requires review"
                    )
                uow.put_product(
                    replace(
                        product,
                        stock=product.stock - item.quantity,
                        reserved=product.reserved - item.quantity,
                        version=product.version + 1,
                    )
                )
            dispatched = replace(
                order, status=OrderStatus.DISPATCHED, version=order.version + 1
            )
            uow.put_order(dispatched)
            # The default adapter is pure/local. A network adapter must instead use
            # a fenced durable outbox; external calls cannot run in this transaction.
            courier: CourierAdapter = SimulatedCourier()
            shipment = courier.book(actor.seller_id, oid, self.clock.now())
            assert approval is not None
            shipment["approved_at"] = approval.created_at.isoformat()
            uow.put_shipment(oid, shipment)
            self._audit(uow, actor, "dispatch.simulated", oid)
            return dispatched

        return self._mutate(
            actor, key, "orders.dispatch:" + oid, [expected_version], change
        )

    def invalidate_evidence(
        self, actor: Actor, key: str, oid: str, expected_version: int
    ) -> Order:
        def change(uow: UnitOfWork) -> Order:
            order = self._order(uow, oid, expected_version)
            if order.status in (OrderStatus.DISPATCHED, OrderStatus.DELIVERED):
                raise DomainError(
                    "incident_required", "Dispatched order requires incident review"
                )
            if (
                order.status in (OrderStatus.CANCELLED, OrderStatus.EXPIRED)
                or order.payment_mode == PaymentMode.COD
            ):
                raise DomainError(
                    "invalid_evidence", "Order cannot accept payment evidence"
                )
            held = replace(
                order,
                status=OrderStatus.HELD,
                payment_status=PaymentStatus.CLAIMED,
                evidence_version=order.evidence_version + 1,
                version=order.version + 1,
                reservation_expires_at=None,
            )
            uow.put_order(held)
            self._audit(uow, actor, "evidence.invalidated_approval", oid)
            return held

        return self._mutate(
            actor, key, "orders.evidence:" + oid, [expected_version], change
        )

    def cancel_order(
        self, actor: Actor, key: str, oid: str, expected_version: int
    ) -> Order:
        def change(uow: UnitOfWork) -> Order:
            order = self._order(uow, oid, expected_version)
            check_order_transition(order.status, OrderStatus.CANCELLED)
            for item in order.items:
                product = uow.get_product(item.product_id)
                if product is None or product.reserved < item.quantity:
                    raise DomainError(
                        "invalid_reservation", "Stock reservation requires review"
                    )
                uow.put_product(
                    replace(
                        product,
                        reserved=product.reserved - item.quantity,
                        version=product.version + 1,
                    )
                )
            cancelled = replace(
                order,
                status=OrderStatus.CANCELLED,
                version=order.version + 1,
                reservation_expires_at=None,
            )
            uow.put_order(cancelled)
            self._audit(uow, actor, "order.cancelled", oid)
            return cancelled

        return self._mutate(
            actor, key, "orders.cancel:" + oid, [expected_version], change
        )

    def get_reservation_settings(self, actor: Actor) -> ReservationSettings:
        return self._read(
            actor, lambda uow: uow.get_reservation_settings() or ReservationSettings()
        )

    def set_reservation_ttl(
        self, actor: Actor, key: str, expected_version: int, ttl_seconds: int | None
    ) -> ReservationSettings:
        self.require_human()
        integer(expected_version, minimum=1)
        candidate = ReservationSettings(ttl_seconds, expected_version + 1)

        def change(uow: UnitOfWork) -> ReservationSettings:
            old = uow.get_reservation_settings() or ReservationSettings()
            if old.version != expected_version:
                raise DomainError("stale_version", "Reservation settings changed", 409)
            uow.put_reservation_settings(candidate)
            self._audit(uow, actor, "settings.reservation_updated", candidate.id)
            return candidate

        return self._mutate(
            actor,
            key,
            "settings.reservation",
            [expected_version, ttl_seconds],
            change,
            owner_only=True,
        )

    def due_expirations(self, actor: Actor, *, limit: int = 10) -> list[Order]:
        integer(limit, minimum=1)
        if limit > 10:
            raise DomainError(
                "invalid_limit", "Expiry batch limit must be at most ten", 422
            )
        return self._read(
            actor, lambda uow: uow.list_due_expirations(self.clock.now(), limit)
        )

    def expire_order(
        self, actor: Actor, key: str, oid: str, expected_version: int
    ) -> Order:
        def change(uow: UnitOfWork) -> Order:
            order = self._order(uow, oid, expected_version)
            now = self.clock.now()
            utc(now)
            if (
                not expiry_eligible(order)
                or uow.allocations_for_order(order.id)
                or uow.current_claims_for_order(order.id, order.evidence_version)
            ):
                raise DomainError(
                    "reservation_protected",
                    "Reservation requires payment or human review",
                    409,
                )
            if (
                order.reservation_expires_at is None
                or order.reservation_expires_at > now
            ):
                raise DomainError(
                    "reservation_not_due", "Reservation is not due for expiry", 409
                )
            check_order_transition(order.status, OrderStatus.EXPIRED)
            for item in order.items:
                product = uow.get_product(item.product_id)
                if product is None or product.reserved < item.quantity:
                    raise DomainError(
                        "invalid_reservation", "Stock reservation requires review", 409
                    )
                uow.put_product(
                    replace(
                        product,
                        reserved=product.reserved - item.quantity,
                        version=product.version + 1,
                    )
                )
            expired = replace(
                order,
                status=OrderStatus.EXPIRED,
                version=order.version + 1,
                reservation_expires_at=None,
            )
            uow.put_order(expired)
            self._audit(uow, actor, "order.expired", order.id)
            return expired

        return self._mutate(
            actor, key, "orders.expire:" + oid, [expected_version], change
        )

    def expire_due_orders(self, actor: Actor, *, limit: int = 10) -> list[Order]:
        expired: list[Order] = []
        for order in self.due_expirations(actor, limit=limit):
            key = sha256(f"expiry:{order.id}:{order.version}".encode()).hexdigest()
            try:
                expired.append(self.expire_order(actor, key, order.id, order.version))
            except DomainError as exc:
                if exc.code not in {
                    "stale_version",
                    "reservation_not_due",
                }:
                    raise
        return expired

    def import_statement_csv(
        self, actor: Actor, key: str, text: str
    ) -> StatementImport:
        if self.reference_key is None:
            raise DomainError(
                "reference_key_required",
                "Reference-matching key is not configured",
                503,
            )
        parsed = parse_csv(text)
        keyed = [
            (reference_digest(actor.seller_id, row.reference, self.reference_key), row)
            for row in parsed.rows
        ]

        def change(uow: UnitOfWork) -> StatementImport:
            import_id = self.ids.new_id()
            imported = duplicates = 0
            new_references: list[str] = []
            for digest, row in keyed:
                existing = uow.get_statement_row(digest)
                if existing is not None:
                    if (existing.amount_paisa, existing.ts, existing.sender_last4) != (
                        row.amount_paisa,
                        row.ts,
                        row.sender_last4,
                    ):
                        raise DomainError(
                            "statement_conflict",
                            "Existing transaction reference has conflicting details",
                            409,
                        )
                    duplicates += 1
                    continue
                statement = StatementRow(
                    digest,
                    digest,
                    row.amount_paisa,
                    row.ts,
                    row.sender_last4,
                    import_id,
                )
                uow.put_statement_row(statement)
                record_statement_row(uow, statement, self.clock.now())
                new_references.append(digest)
                imported += 1
            record = StatementImport(
                import_id, parsed.row_count, imported, duplicates, parsed.errors
            )
            uow.put_statement_import(record)
            if self.statement_scheduler is not None:
                self.statement_scheduler(uow, actor, tuple(new_references))
            self._audit(uow, actor, "statement.imported", record.id)
            return record

        return self._mutate(actor, key, "statements.import", ["csv", text], change)
