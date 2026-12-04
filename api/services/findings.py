"""Atomic factual investigations and neutral, approval-gated clarification drafts."""

import json
from hashlib import sha256

from api.domain.backend import BusinessSettings, ClarificationDraft, Investigation
from api.domain.graph import GraphEdge, GraphNode, edge_id, node_id
from api.domain.models import PaymentStatus
from api.domain.payments import PaymentClaim, ReconciliationDecision
from api.interfaces import Clock
from api.repo.base import UnitOfWork
from api.services.reconciliation import RULE_TEXT

CLARIFICATIONS = {
    "en": "We could not confirm this payment yet. Please share the transaction reference, payment time and sender's last four digits. Your order is on hold while we check the merchant records.",
    "roman_ur": "Abhi payment confirm nahin ho saki. Meherbani karke transaction reference, payment ka waqt aur sender ke aakhri chaar digits share karein. Merchant record check hone tak order hold par hai.",
    "ur": "ابھی ادائیگی کی تصدیق نہیں ہو سکی۔ براہ کرم ٹرانزیکشن ریفرنس، ادائیگی کا وقت اور بھیجنے والے کے آخری چار ہندسے بتائیں۔ ریکارڈ کی جانچ تک آرڈر روک دیا گیا ہے۔",
}

EVIDENCE_REQUESTS = {
    "en": {
        "amount": "Please share the exact transfer amount, transaction reference and payment time. The amount differs from the available merchant record or order total. The seller will review it; no extra payment is requested by this message.",
        "duplicate": "Please share the transaction reference, payment time and sender's last four digits for this order. The same reference or receipt appears in another claim, so we need independent matching evidence. This does not establish wrongdoing.",
        "sender": "Please confirm the sender's last four digits and transaction reference. The sender details do not match the available merchant record. Please do not send full account or identity numbers.",
        "receipt": "Please share a clear original receipt and the actual payment time. Some receipt details or timing need review. A receipt alone cannot confirm payment; the seller must also match a merchant record.",
        "record": "Please confirm the transaction reference and payment time. The seller has not found a matching merchant record yet and will review their own records. Your order remains on hold; this is not a request to pay again.",
    },
    "roman_ur": {
        "amount": "Transfer ki asal raqam, transaction reference aur payment ka waqt batayein. Raqam merchant record ya order ke total se mukhtalif hai. Seller jaiza lega; is paigham mein mazeed payment nahin maangi gayi.",
        "duplicate": "Is order ka transaction reference, payment ka waqt aur sender ke aakhri chaar digits batayein. Yehi reference ya receipt doosray claim mein bhi hai; alag matching saboot chahiye. Is se ghalat kaam sabit nahin hota.",
        "sender": "Sender ke aakhri chaar digits aur transaction reference confirm karein. Sender ki tafseel merchant record se mukhtalif hai. Poora account ya shanakhti number na bhejein.",
        "receipt": "Saaf asal receipt aur payment ka asal waqt bhejein. Receipt ki tafseel ya waqt ka jaiza chahiye. Sirf receipt se payment confirm nahin hoti; merchant record se milan bhi zaroori hai.",
        "record": "Transaction reference aur payment ka waqt confirm karein. Seller ko matching merchant record abhi nahin mila; woh apne records check karega. Order hold par hai; dobara payment ka mutalba nahin hai.",
    },
    "ur": {
        "amount": "منتقلی کی اصل رقم، ٹرانزیکشن حوالہ اور ادائیگی کا وقت بتائیں۔ رقم دستیاب مرچنٹ ریکارڈ یا آرڈر کی کل رقم سے مختلف ہے۔ فروخت کنندہ جائزہ لے گا؛ اس پیغام میں مزید ادائیگی نہیں مانگی گئی۔",
        "duplicate": "اس آرڈر کا ٹرانزیکشن حوالہ، ادائیگی کا وقت اور بھیجنے والے کے آخری چار ہندسے بتائیں۔ یہی حوالہ یا رسید ایک اور دعوے میں بھی ہے؛ الگ ملنے والا ثبوت درکار ہے۔ اس سے غلط کام ثابت نہیں ہوتا۔",
        "sender": "بھیجنے والے کے آخری چار ہندسے اور ٹرانزیکشن حوالہ بتائیں۔ بھیجنے والے کی تفصیل دستیاب مرچنٹ ریکارڈ سے مختلف ہے۔ مکمل اکاؤنٹ یا شناختی نمبر نہ بھیجیں۔",
        "receipt": "واضح اصل رسید اور ادائیگی کا اصل وقت بھیجیں۔ رسید کی تفصیل یا وقت کا جائزہ درکار ہے۔ صرف رسید ادائیگی کی تصدیق نہیں کرتی؛ مرچنٹ ریکارڈ سے ملنا بھی ضروری ہے۔",
        "record": "ٹرانزیکشن حوالہ اور ادائیگی کا وقت بتائیں۔ فروخت کنندہ کو ملتا ہوا مرچنٹ ریکارڈ ابھی نہیں ملا اور وہ اپنے ریکارڈ کا جائزہ لے گا۔ آرڈر فی الحال روکا گیا ہے؛ دوبارہ ادائیگی کا مطالبہ نہیں ہے۔",
    },
}


def clarification_request(language: str, rules: tuple[str, ...]) -> str:
    reason = (
        "duplicate"
        if {"R4", "R8"}.intersection(rules)
        else "amount"
        if "R2" in rules
        else "sender"
        if "R7" in rules
        else "receipt"
        if "R6" in rules
        else "record"
    )
    return EVIDENCE_REQUESTS[language][reason]


def stage_findings(
    uow: UnitOfWork,
    clock: Clock,
    claim: PaymentClaim,
    decision: ReconciliationDecision,
    outcome: PaymentStatus,
    related: tuple[PaymentClaim, ...],
    row_version: int | None,
) -> bool:
    identity = sha256(
        json.dumps(
            [
                claim.id,
                claim.evidence_version,
                outcome.value,
                decision.rule_codes,
                row_version,
                sorted(
                    (c.id, c.evidence_version, c.sender_last4, c.advisory_hold)
                    for c in related
                ),
            ]
        ).encode()
    ).hexdigest()
    if uow.get_investigation(identity) is not None:
        return False
    explanations = tuple(RULE_TEXT[code] for code in decision.rule_codes) + (
        f"Recorded result after independent ledger guards: {outcome.value}.",
        f"Transaction fingerprint {claim.reference_digest[:12]}; merchant row {'present' if row_version else 'missing'}.",
    )
    record = Investigation(
        identity,
        claim.id,
        claim.order_id,
        claim.evidence_version,
        outcome.value,
        decision.rule_codes,
        explanations,
        clock.now(),
    )
    uow.put_investigation(record)
    node = GraphNode(
        node_id("decision", identity),
        "decision",
        identity,
        "agent",
        record.ts,
        "reconciliation",
    )
    uow.put_graph_node(node)
    start = node_id("order", claim.order_id)
    edge = GraphEdge(
        edge_id(
            claim.order_id,
            None,
            start,
            node.id,
            "decided_by",
            "event",
            claim.reference_digest,
        ),
        claim.order_id,
        None,
        start,
        node.id,
        "decided_by",
        "event",
        claim.reference_digest,
        "agent",
        record.ts,
    )
    uow.put_graph_edge(edge)
    if outcome != PaymentStatus.VERIFIED:
        settings = uow.get_business_settings() or BusinessSettings()
        order = uow.get_order(claim.order_id)
        customer = uow.get_customer(order.customer_id) if order is not None else None
        language = customer.language if customer is not None else settings.language
        draft_id = sha256(
            f"draft:{claim.order_id}:{claim.evidence_version}".encode()
        ).hexdigest()
        if uow.get_draft(draft_id) is None:
            uow.put_draft(
                ClarificationDraft(
                    draft_id,
                    claim.order_id,
                    claim.evidence_version,
                    language,
                    clarification_request(language, decision.rule_codes),
                    record.ts,
                )
            )
    return True
