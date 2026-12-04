"""Canonical hashes of transaction-local business changes, never raw audit payloads."""

import json
from collections.abc import Mapping
from dataclasses import asdict, is_dataclass
from datetime import datetime
from hashlib import sha256
from typing import Any, cast

from api.domain.models import Product
from api.domain.privacy import ErasureRequest, RetentionPlan

EXCLUDED = {
    "audit_log",
    "idempotency",
    "runtime",
    "payment_locks",
    "rate_windows",
    "api_limits",
    "outbox_meta",
}


def canonical(value: object) -> object:
    if is_dataclass(value):
        record = value
        value = asdict(cast(Any, record))
        if isinstance(record, Product):
            value["variant_attributes"] = dict(record.variant_attributes)
        if isinstance(record, ErasureRequest):
            value["receipts"] = [
                {"key": key, "payload": digest, "version": version, "phase": phase}
                for key, digest, version, phase in record.receipts
            ]
        if isinstance(record, RetentionPlan):
            value["messages"] = [
                {"conversation_id": cid, "message_id": mid}
                for cid, mid in record.messages
            ]
    if isinstance(value, dict):
        return {
            ("not_before" if key == "next_attempt" else str(key)): canonical(item)
            for key, item in sorted(value.items(), key=lambda pair: str(pair[0]))
            if key not in {"schema_version", "created_at", "updated_at"}
        }
    if isinstance(value, (list, tuple)):
        return [canonical(item) for item in value]
    if isinstance(value, datetime):
        return value.isoformat()
    return value


def state_hashes(
    before: Mapping[tuple[str, str], object], after: Mapping[tuple[str, str], object]
) -> tuple[str, str]:
    keys = sorted(
        key
        for key in after
        if key[0] not in EXCLUDED
        and canonical(before.get(key)) != canonical(after[key])
    )

    def digest(records: Mapping[tuple[str, str], object]) -> str:
        payload = [
            [collection, identity, canonical(records.get((collection, identity)))]
            for collection, identity in keys
        ]
        return sha256(
            json.dumps(
                payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True
            ).encode()
        ).hexdigest()

    return digest(before), digest(after)
