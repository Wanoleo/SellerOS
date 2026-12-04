"""Human workflows and bounded read models; no model-selected writes."""

from dataclasses import asdict, replace
from hashlib import sha256

from api.adapters.channel import ApprovedOutboundChannel, SimulatedDelivery
from api.domain.backend import BusinessSettings, ClarificationDraft, StatementProposal
from api.domain.models import (
    Actor,
    AuditEvent,
    DomainError,
    Order,
    OrderStatus,
    StatementImport,
    StatementRow,
    identifier,
)
from api.domain.payments import PaymentClaim
from api.domain.state import check_order_transition
from api.repo.base import UnitOfWork
from api.services.commerce import CommerceService
from api.services.graph_events import record_statement_row
from api.services.statement_csv import ParsedRow, reference_digest


class OperationsService(CommerceService):
    def activity(
        self, actor: Actor, after_sequence: int = 0, limit: int = 50
    ) -> list[AuditEvent]:
        from api.domain.models import integer

        integer(after_sequence)
        self._page(limit, None)
        return list(
            self._read(actor, lambda uow: uow.list_activity(after_sequence, limit))
        )

    def get_settings(self, actor: Actor) -> BusinessSettings:
        return self._read(
            actor, lambda uow: uow.get_business_settings() or BusinessSettings()
        )

    def update_settings(
        self,
        actor: Actor,
        key: str,
        expected_version: int,
        settings: BusinessSettings,
        *,
        provided_fields: frozenset[str] | None = None,
    ) -> BusinessSettings:
        self.require_human()
        values = asdict(settings)
        allowed = set(values) - {"id", "version"}
        if provided_fields is not None and not provided_fields <= allowed:
            raise DomainError("invalid_settings", "Unknown policy fields", 422)

        def change(uow: UnitOfWork) -> BusinessSettings:
            previous = uow.get_business_settings() or BusinessSettings()
            if previous.version != expected_version:
                raise DomainError("stale_version", "Business settings changed")
            updated = (
                replace(settings, version=previous.version + 1)
                if provided_fields is None
                else replace(
                    previous,
                    **{name: values[name] for name in provided_fields},
                    version=previous.version + 1,
                )
            )
            uow.put_business_settings(updated)
            self._audit(uow, actor, "settings.business_updated", updated.id)
            return updated

        payload: list[object] = [expected_version, values]
        if provided_fields is not None:
            payload.append({"provided_fields": sorted(provided_fields)})
        return self._mutate(
            actor,
            key,
            "settings.business",
            payload,
            change,
            owner_only=True,
        )

    def list_imports(
        self, actor: Actor, limit: int = 50, cursor: str | None = None
    ) -> list[StatementImport]:
        self._page(limit, cursor)
        return self._read(actor, lambda uow: uow.list_statement_imports(limit, cursor))

    def get_import(self, actor: Actor, iid: str) -> StatementImport | StatementProposal:
        def read(uow: UnitOfWork) -> StatementImport | StatementProposal:
            result = uow.get_statement_import(
                identifier(iid)
            ) or uow.get_statement_proposal(iid)
            if result is None:
                raise DomainError("not_found", "Statement import not found", 404)
            return result

        return self._read(actor, read)

    def propose_statement(
        self, actor: Actor, key: str, rows: tuple[ParsedRow, ...]
    ) -> StatementProposal:
        """Typed extraction boundary: pending rows are NEVER ledger merchant records."""
        if self.reference_key is None:
            raise DomainError(
                "reference_key_required", "Reference matching is not configured", 503
            )
        if not 1 <= len(rows) <= 10:
            raise DomainError(
                "invalid_rows", "Provide one to ten extracted SMS rows", 422
            )
        keyed = [
            (reference_digest(actor.seller_id, row.reference, self.reference_key), row)
            for row in rows
        ]

        def change(uow: UnitOfWork) -> StatementProposal:
            iid = self.ids.new_id()
            if (
                uow.get_statement_proposal(iid) is not None
                or uow.get_statement_import(iid) is not None
            ):
                raise DomainError("id_collision", "Import identifier already exists")
            proposal = StatementProposal(
                iid,
                tuple(
                    StatementRow(d, d, row.amount_paisa, row.ts, row.sender_last4, iid)
                    for d, row in keyed
                ),
                self.clock.now(),
            )
            uow.put_statement_proposal(proposal)
            self._audit(uow, actor, "statement.proposed", iid)
            return proposal

        # Hash only normalized keyed rows: raw financial identifiers never persist.
        payload = [
            (digest, row.amount_paisa, row.ts.isoformat(), row.sender_last4)
            for digest, row in keyed
        ]
        return self._mutate(actor, key, "statements.propose", payload, change)

    def confirm_statement(
        self, actor: Actor, key: str, iid: str, expected_version: int
    ) -> StatementImport:
        self.require_human()

        def change(uow: UnitOfWork) -> StatementImport:
            proposal = uow.get_statement_proposal(identifier(iid))
            if proposal is None:
                raise DomainError("not_found", "Pending statement not found", 404)
            if proposal.version != expected_version:
                raise DomainError("stale_version", "Statement proposal changed")
            if proposal.status != "pending_confirm":
                raise DomainError("already_confirmed", "Statement is already confirmed")
            imported = duplicate = 0
            new_rows: list[StatementRow] = []
            for row in proposal.rows:
                existing = uow.get_statement_row(row.id)
                if existing is not None:
                    if (existing.amount_paisa, existing.ts, existing.sender_last4) != (
                        row.amount_paisa,
                        row.ts,
                        row.sender_last4,
                    ):
                        raise DomainError(
                            "statement_conflict",
                            "Merchant reference has conflicting details",
                        )
                    duplicate += 1
                else:
                    new_rows.append(row)
            # Callers compose a durable trigger within this same transaction.
            if self.statement_scheduler is not None:
                self.statement_scheduler(uow, actor, tuple(row.id for row in new_rows))
            for row in new_rows:
                uow.put_statement_row(row)
                record_statement_row(uow, row, self.clock.now())
                imported += 1
            record = StatementImport(
                iid, len(proposal.rows), imported, duplicate, (), source="sms"
            )
            uow.put_statement_import(record)
            uow.put_statement_proposal(
                replace(proposal, status="confirmed", version=proposal.version + 1)
            )
            self._audit(uow, actor, "statement.confirmed", iid)
            return record

        return self._mutate(
            actor, key, "statements.confirm:" + iid, [expected_version], change
        )

    def list_claims(
        self, actor: Actor, limit: int = 50, cursor: str | None = None
    ) -> list[PaymentClaim]:
        self._page(limit, cursor)
        return list(self._read(actor, lambda uow: uow.list_claims(limit, cursor)))

    def list_drafts(
        self, actor: Actor, limit: int = 50, cursor: str | None = None
    ) -> list[ClarificationDraft]:
        self._page(limit, cursor)
        return self._read(actor, lambda uow: uow.list_drafts(limit, cursor))

    def approve_draft(
        self, actor: Actor, key: str, did: str, expected_version: int
    ) -> ClarificationDraft:
        self.require_human()
        self.require_simulation(actor)

        def change(uow: UnitOfWork) -> ClarificationDraft:
            policy = uow.get_business_settings() or BusinessSettings()
            if policy.outbound_approval_role == "owner_only":
                self._check_role(actor, uow.member_role(actor.uid), owner_only=True)
            draft = uow.get_draft(identifier(did))
            if draft is None:
                raise DomainError("not_found", "Draft not found", 404)
            order = self._order(uow, draft.order_id)
            if (
                draft.version != expected_version
                or draft.evidence_version != order.evidence_version
            ):
                raise DomainError("stale_version", "Draft or payment evidence changed")
            if draft.status != "pending" or order.status != OrderStatus.HELD:
                raise DomainError(
                    "invalid_state", "Draft is no longer eligible for sending"
                )
            channel: ApprovedOutboundChannel = SimulatedDelivery()
            receipt = channel.send_approved(actor.seller_id, draft.id, self.clock.now())
            sent = replace(
                draft,
                status="sent",
                version=draft.version + 1,
                approver_uid=actor.uid,
                sent_at=receipt.sent_at,
                provider_id=receipt.provider_id,
            )
            uow.put_draft(sent)
            self._audit(uow, actor, "message.approved_simulated", sent.id)
            return sent

        return self._mutate(
            actor, key, "drafts.approve:" + did, [expected_version], change
        )

    def get_shipment(self, actor: Actor, oid: str) -> dict[str, str | bool]:
        def read(uow: UnitOfWork) -> dict[str, str | bool]:
            order = self._order(uow, oid)
            shipment = uow.get_shipment(oid)
            if shipment is None:
                raise DomainError("not_found", "Shipment not found", 404)
            return {**shipment, "status": order.status.value}

        return self._read(actor, read)

    def mark_delivered(
        self, actor: Actor, key: str, oid: str, expected_version: int
    ) -> Order:
        self.require_human()
        self.require_simulation(actor)

        def change(uow: UnitOfWork) -> Order:
            order = self._order(uow, oid, expected_version)
            shipment = uow.get_shipment(oid)
            if shipment is None or shipment.get("simulated") is not True:
                raise DomainError("shipment_required", "Simulated shipment is required")
            check_order_transition(order.status, OrderStatus.DELIVERED)
            delivered = replace(
                order, status=OrderStatus.DELIVERED, version=order.version + 1
            )
            uow.put_order(delivered)
            uow.put_shipment(
                oid, {**shipment, "delivered_at": self.clock.now().isoformat()}
            )
            self._audit(uow, actor, "shipment.delivered_simulated", oid)
            return delivered

        return self._mutate(
            actor, key, "shipments.deliver:" + oid, [expected_version], change
        )

    @staticmethod
    def draft_id(oid: str, version: int) -> str:
        return sha256(f"draft:{oid}:{version}".encode()).hexdigest()
