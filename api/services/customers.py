"""Tenant-scoped contact/history access and versioned encrypted profile updates."""

import re
from dataclasses import dataclass

from api.domain.customers import CustomerProfile
from api.domain.jobs import JobKind
from api.domain.models import Actor, DomainError, identifier, integer
from api.interfaces import Clock
from api.repo.base import Repository, UnitOfWork
from api.security.customer_vault import CustomerVault
from api.services.commerce import CommerceService
from api.services.execution import current_fence
from api.services.normalization import phone_digest, phone_e164


@dataclass(frozen=True)
class CustomerView:
    id: str
    name: str
    phone: str
    address: str
    preferences: str
    language: str
    version: int


class CustomerService(CommerceService):
    def __init__(
        self,
        repo: Repository,
        vault: CustomerVault,
        reference_key: bytes | None,
        clock: Clock | None = None,
    ) -> None:
        super().__init__(repo, clock=clock, reference_key=reference_key)
        self.vault = vault

    def view(self, actor: Actor, record: CustomerProfile) -> CustomerView:
        values = self.vault.open(actor.seller_id, record.id, record.sealed)
        return CustomerView(
            record.id,
            values["name"],
            values["phone"],
            values["address"],
            values["preferences"],
            record.language,
            record.version,
        )

    def get(self, actor: Actor, cid: str) -> CustomerView:
        def read(uow: UnitOfWork) -> CustomerView:
            record = uow.get_customer(identifier(cid))
            if record is None:
                raise DomainError("not_found", "Customer not found", 404)
            return self.view(actor, record)

        return self._read(actor, read)

    def list(
        self, actor: Actor, limit: int = 50, cursor: str | None = None
    ) -> list[CustomerView]:
        self._page(limit, cursor)
        return self._read(
            actor,
            lambda uow: [
                self.view(actor, record) for record in uow.list_customers(limit, cursor)
            ],
        )

    def upsert(
        self,
        actor: Actor,
        key: str,
        cid: str,
        expected_version: int,
        name: str,
        phone: str,
        address: str,
        preferences: str,
        language: str,
        *,
        _conversation_binding: tuple[str, int, str] | None = None,
    ) -> CustomerProfile:
        if _conversation_binding is None:
            self.require_human()
        elif current_fence.get() is None:
            raise DomainError(
                "job_required", "Customer intake requires a sales worker", 403
            )
        identifier(cid)
        integer(expected_version)
        for text, maximum in ((name, 120), (address, 500), (preferences, 1000)):
            if (
                not isinstance(text, str)
                or len(text) > maximum
                or re.search(r"\d(?:[ -]?\d){8,}", text)
            ):
                raise DomainError(
                    "invalid_customer",
                    "Bounded contact text without financial identifiers required",
                    422,
                )
        if not name.strip():
            raise DomainError("invalid_customer", "Customer name is required", 422)
        normalized_phone = phone_e164(phone) if phone else ""
        if self.reference_key is None:
            raise DomainError(
                "reference_key_required", "Contact matching is not configured", 503
            )
        phone_hash = (
            phone_digest(actor.seller_id, normalized_phone, self.reference_key)
            if phone
            else None
        )
        # Encrypt before the retryable transaction; neither logs nor replay records contain plain contacts.
        sealed = self.vault.seal(
            actor.seller_id,
            cid,
            {
                "name": name,
                "phone": normalized_phone,
                "address": address,
                "preferences": preferences,
            },
        )

        def change(uow: UnitOfWork) -> CustomerProfile:
            if _conversation_binding is not None:
                conversation_id, conversation_version, message_id = (
                    _conversation_binding
                )
                conversation = uow.get_conversation(conversation_id)
                fence = current_fence.get()
                assert fence is not None
                job = uow.get_job(fence.job_id)
                message = uow.get_message(conversation_id, message_id)
                if (
                    conversation is None
                    or conversation.customer_id != cid
                    or conversation.version != conversation_version
                    or conversation.human_takeover
                    or job is None
                    or job.kind != JobKind.SALES_MESSAGE
                    or job.target_id != message_id
                    or message is None
                    or message.run_id != job.id
                ):
                    raise DomainError(
                        "sales_context_changed", "Sales contact context changed", 409
                    )
            old = uow.get_customer(cid)
            if (old.version if old is not None else 0) != expected_version:
                raise DomainError("stale_version", "Customer profile changed", 409)
            updated = CustomerProfile(
                cid,
                phone_hash,
                sealed,
                language,
                old.ts if old else self.clock.now(),
                version=expected_version + 1,
            )
            uow.put_customer(updated)
            self._audit(
                uow, actor, "customer.updated" if old else "customer.created", cid
            )
            return updated

        return self._mutate(
            actor,
            key,
            "customers.upsert:" + cid,
            [
                expected_version,
                name,
                phone_hash,
                address,
                preferences,
                language,
                *(
                    [list(_conversation_binding)]
                    if _conversation_binding is not None
                    else []
                ),
            ],
            change,
        )
