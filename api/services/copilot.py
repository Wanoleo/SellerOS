"""Grounded read-only backend facade; optional AI phrasing belongs to the AI adapter."""

import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal

from api.domain.messages import validate_text
from api.domain.models import Actor, DomainError
from api.domain.sales import rupees
from api.services.insights import PKT, InsightService
from api.services.statement_csv import digits


@dataclass(frozen=True)
class CopilotAnswer:
    mode: Literal["deterministic"]
    intent: str
    answer: str
    citations: tuple[str, ...]
    numbers: dict[str, int | None]


def question_period(question: str, now: datetime) -> tuple[date | None, date | None]:
    text = digits(question.casefold())
    today = now.astimezone(PKT).date()
    dates = re.findall(r"\d{4}-\d{2}-\d{2}", text)
    try:
        if dates:
            if len(dates) > 2:
                raise ValueError("Too many dates")
            start, end = date.fromisoformat(dates[0]), date.fromisoformat(dates[-1])
        elif match := re.search(r"last\s+(-?\d+)\s+days", text):
            count = int(match[1])
            if not 1 <= count <= 366:
                raise ValueError("Invalid day range")
            start, end = today - timedelta(days=count - 1), today
        elif any(word in text for word in ("yesterday", "گزشتہ روز", "guzra kal")):
            start = end = today - timedelta(days=1)
        elif any(word in text for word in ("last week", "pichla hafta", "گزشتہ ہفتے")):
            end = today - timedelta(days=today.weekday() + 1)
            start = end - timedelta(days=6)
        elif any(
            word in text for word in ("this week", "is haftay", "اس ہفتے", "weekly")
        ):
            start, end = today - timedelta(days=today.weekday()), today
        elif any(word in text for word in ("this month", "اس مہینے", "is mahinay")):
            start, end = today.replace(day=1), today
        elif any(word in text for word in ("today", "aaj", "آج")):
            start = end = today
        else:
            return None, None
        if start > end or (end - start).days > 365:
            raise ValueError("Invalid range")
        return start, end
    except (ValueError, OverflowError) as exc:
        raise DomainError(
            "invalid_date",
            "Use valid ordered ISO dates or a range of up to 366 days",
            422,
        ) from exc


def ask(
    insights: InsightService, actor: Actor, question: str, language: str | None = None
) -> CopilotAnswer:
    validate_text(question)
    text = question.casefold()
    start, end = question_period(question, insights.clock.now())
    metrics = insights.metrics(actor, start, through=end)
    lang = language or (
        "ur"
        if re.search(r"[\u0600-\u06ff]", text)
        else "roman_ur"
        if any(word in text for word in ("munafa", "kitna", "kitni", "aaj", "hafta"))
        else "en"
    )
    scope = (
        f"{start.isoformat()} — {end.isoformat()} (PKT)"
        if start and end
        else {
            "en": "all recorded dates",
            "ur": "تمام درج شدہ تاریخیں",
            "roman_ur": "tamam darj shuda tareekhein",
        }[lang]
    )
    citations = list(metrics["citations"])
    numbers: dict[str, int | None]
    if any(word in text for word in ("profit", "munafa", "منافع")):
        intent = "profit"
        amount = metrics["profit_paisa"]
        answer = (
            f"Gross margin: Rs {rupees(amount)}. Excludes shipping, fees, tax and refunds."
            if amount is not None
            else "Gross margin is unknown because some fulfilled items have no recorded cost."
        )
        if lang == "ur":
            answer = (
                f"مجموعی منافع: Rs {rupees(amount)}۔ شپنگ، فیس، ٹیکس اور واپسی شامل نہیں۔"
                if amount is not None
                else "کچھ فروخت شدہ اشیا کی لاگت درج نہیں، اس لیے منافع معلوم نہیں۔"
            )
        elif lang == "roman_ur":
            answer = (
                f"Gross munafa: Rs {rupees(amount)}. Shipping, fees, tax aur refunds shamil nahin."
                if amount is not None
                else "Kuch ashya ki laagat darj nahin; munafa maloom nahin."
            )
        numbers = {"profit_paisa": metrics["profit_paisa"]}
    elif any(word in text for word in ("pending", "payment", "ادائیگی")):
        intent = "pending_payments"
        numbers = {
            "pending_count": metrics["pending_payment_count"],
            "pending_paisa": metrics["pending_payment_paisa"],
        }
        count, amount_text = (
            metrics["pending_payment_count"],
            rupees(metrics["pending_payment_paisa"]),
        )
        answer = f"Pending prepaid orders: {count}; amount awaiting verification: Rs {amount_text}."
        if lang == "ur":
            answer = f"تصدیق کے منتظر پیشگی ادائیگی والے آرڈر: {count}۔ رقم: Rs {amount_text}۔"
        elif lang == "roman_ur":
            answer = (
                f"Payment tasdeeq ke muntazir orders: {count}. Raqam Rs {amount_text}."
            )
    elif any(word in text for word in ("stock", "restock", "reorder", "دوبارہ")):
        inventory = insights.inventory(actor)
        intent = "restock"
        numbers = {
            "low_stock_products": sum(item["low_stock"] is True for item in inventory)
        }
        low = [item for item in inventory if int(item["recommended_quantity"]) > 0]
        products = insights._read(actor, insights._products)
        names = {product.id: product.name for product in products}
        suggestions = "; ".join(
            f"{names.get(str(item['product_id']), str(item['product_id']))}: {item['recommended_quantity']}"
            for item in low[:5]
        )
        answer = f"Recommended replenishment units (top five): {suggestions or 'none'}. Based on fulfilled units in the last seven days, available stock, seller target days and low-stock thresholds. These are recommendations, not purchase orders."
        if lang == "ur":
            answer = f"دوبارہ منگوانے کی تجویز، زیادہ سے زیادہ پانچ اشیا: {suggestions or 'کوئی نہیں'}۔ حساب گزشتہ سات دن کی فروخت، دستیاب اسٹاک اور مقررہ حد پر مبنی ہے۔ یہ خریداری کا آرڈر نہیں۔"
        elif lang == "roman_ur":
            answer = f"Dobara mangwane ki tajweez (pehli paanch ashya): {suggestions or 'koi nahin'}. Pichlay saat din ki farokht, stock aur seller ki had par mabni; khareed ka order nahin."
        citations.extend("products:" + str(item["product_id"]) for item in low[:5])
    elif any(word in text for word in ("suspicious", "held", "conflict", "مشکوک")):
        intent = "held_orders"
        numbers = {
            "held_count": metrics["held_count"],
            "held_paisa": metrics["held_value_paisa"],
        }
        answer = f"Orders currently held for review: {metrics['held_count']}. A hold is not proof of fraud."
        if lang == "ur":
            answer = f"جائزے کے لیے روکے گئے آرڈر: {metrics['held_count']}۔ روکا جانا دھوکا ثابت نہیں کرتا۔"
        elif lang == "roman_ur":
            answer = f"Jaizay ke liye rokay gaye orders: {metrics['held_count']}. Hold hona fraud ka saboot nahin."
    elif any(word in text for word in ("best", "sell", "فروخت")):
        intent = "best_sellers"
        numbers = {"fulfilled_revenue_paisa": metrics["fulfilled_revenue_paisa"]}
        products = insights._read(actor, insights._products)
        names = {product.id: product.name for product in products}
        best = "; ".join(
            f"{names.get(str(item['product_id']), str(item['product_id']))}: {item['quantity']}"
            for item in metrics["best_sellers"][:5]
        )
        answer = f"Best sellers by fulfilled units (top five): {best or 'no fulfilled sales'}. Fulfilled revenue: Rs {rupees(metrics['fulfilled_revenue_paisa'])}."
        if lang == "ur":
            answer = f"فروخت شدہ تعداد کے لحاظ سے پانچ نمایاں اشیا: {best or 'کوئی فروخت نہیں'}۔ مکمل فروخت کی آمدنی: Rs {rupees(metrics['fulfilled_revenue_paisa'])}۔"
        elif lang == "roman_ur":
            answer = f"Farokht ke lihaz se paanch behtareen ashya: {best or 'koi farokht nahin'}. Fulfilled aamdani Rs {rupees(metrics['fulfilled_revenue_paisa'])}."
    elif any(
        word in text
        for word in ("revenue", "sales", "income", "آمدنی", "bikri", "aamdani")
    ):
        intent = "revenue"
        numbers = {"fulfilled_revenue_paisa": metrics["fulfilled_revenue_paisa"]}
        value = rupees(metrics["fulfilled_revenue_paisa"])
        answer = f"Fulfilled revenue: Rs {value}. Only dispatched/delivered orders are counted; held orders are excluded."
        if lang == "ur":
            answer = f"مکمل فروخت کی آمدنی: Rs {value}۔ صرف روانہ یا پہنچائے گئے آرڈر شامل ہیں؛ روکے گئے آرڈر شامل نہیں۔"
        elif lang == "roman_ur":
            answer = f"Fulfilled aamdani: Rs {value}. Sirf dispatched ya delivered orders shamil hain; held orders nahin."
    else:
        intent = "summary"
        low_count = sum(item["low_stock"] is True for item in insights.inventory(actor))
        numbers = {
            "order_count": metrics["order_count"],
            "held_count": metrics["held_count"],
            "pending_count": metrics["pending_payment_count"],
            "fulfilled_revenue_paisa": metrics["fulfilled_revenue_paisa"],
            "current_low_stock_count": low_count,
        }
        revenue = rupees(metrics["fulfilled_revenue_paisa"])
        answer = f"Recorded orders: {metrics['order_count']}; held for review: {metrics['held_count']}; pending prepaid orders: {metrics['pending_payment_count']}; fulfilled revenue: Rs {revenue}. Currently low-stock products: {low_count}. Revenue is grouped by order confirmation date, not bank cash receipts."
        if lang == "ur":
            answer = f"درج شدہ آرڈر: {metrics['order_count']}۔ روکے گئے: {metrics['held_count']}۔ پیشگی ادائیگی کے منتظر: {metrics['pending_payment_count']}۔ مکمل فروخت کی آمدنی: Rs {revenue}۔ اس وقت کم اسٹاک والی اشیا: {low_count}۔ آمدنی آرڈر کی تصدیق کی تاریخ کے حساب سے ہے، بینک میں رقم آنے کی تاریخ سے نہیں۔"
        elif lang == "roman_ur":
            answer = f"Darj orders: {metrics['order_count']}; held: {metrics['held_count']}; payment ke muntazir: {metrics['pending_payment_count']}; fulfilled aamdani Rs {revenue}. Is waqt kam stock wali ashya: {low_count}. Aamdani order confirmation ki tareekh par hai, bank cash receipt par nahin."
    answer += f" [{scope}]"
    return CopilotAnswer(
        "deterministic", intent, answer, tuple(dict.fromkeys(citations)), numbers
    )
