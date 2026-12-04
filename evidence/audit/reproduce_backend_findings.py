"""Isolated synthetic audit reproductions; does not modify application records."""

import json

from api.ai_contracts import ReceiptExtraction, ingest_extraction
from api.demo import synthetic_receipt
from api.domain.models import PaymentMode
from api.security.admission import AdmissionMiddleware
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.evidence import EvidenceService
from api.services.reconciliation import RuleReconciler
from api.tests.test_payments import CSV, TIME, evidence, setup


def confidence_reproduction() -> dict[str, object]:
    payments, repo, owner, pid = setup()
    payments.reconciler = RuleReconciler()
    payments.import_statement_csv(owner, "csv", CSV)
    images = EvidenceService(repo, MemoryEvidenceStorage())
    receipt = images.upload(owner, "image", synthetic_receipt("A1"), "image/png")
    orders = [payments.confirm_order(owner, f"o{i}", f"customer-{i}", [(pid, 1)], PaymentMode.PREPAID) for i in range(2)]
    payments.record_claim(owner, "first", orders[0].id, orders[0].version,
        evidence(evidence_id=receipt.id, evidence_sha256=receipt.sha256, sender_last4=None),
        require_stored_evidence=True)
    extraction = ReceiptExtraction(reference="TXN-A1", amount_paisa=500000, timestamp=TIME,
        sender_last4="1234", confidence_bps={"reference": 10000, "amount": 10000, "timestamp": 10000})
    claim = ingest_extraction(payments, images, owner, "extracted", orders[1].id,
                                orders[1].version, receipt.id, extraction)
    result = payments.reconcile_claim(owner, "reconcile", claim.id, claim.version)
    return {"sender_confidence_present": "sender" in extraction.confidence_bps,
            "advisory_hold": claim.advisory_hold, "resolved_payment_status": result.payment_status.value}


def admission_reproduction() -> dict[str, object]:
    # Drive coroutines directly; no sockets or event loop needed. The suspended
    # downstream handler models already-authorized long-lived SSE responses.
    class Suspended:
        def __await__(self):
            yield "stream_open"

    async def stream(scope, receive, send):
        await Suspended()

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    output = []

    async def send(message):
        output.append(message)

    middleware = AdmissionMiddleware(stream)
    scope = {"type": "http", "method": "GET", "path": "/sellers/synthetic/feed",
             "headers": [], "client": ("127.0.0.1", 12345), "state": {}}
    active = []
    try:
        for _ in range(32):
            coroutine = middleware(dict(scope), receive, send)
            assert coroutine.send(None) == "stream_open"
            active.append(coroutine)
        health = middleware({**scope, "path": "/health"}, receive, send)
        try:
            health.send(None)
        except StopIteration:
            pass
        status = next(message["status"] for message in output if message["type"] == "http.response.start")
        return {"held_stream_slots": len(active), "unrelated_health_status": status}
    finally:
        for coroutine in active:
            coroutine.close()


if __name__ == "__main__":
    print(json.dumps({"synthetic": True, "sender_confidence": confidence_reproduction(),
                      "shared_admission": admission_reproduction()}, indent=2))
