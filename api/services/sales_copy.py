"""Localized deterministic messages; no ungrounded model-authored commitments."""

COPY = {
    "en": {
        "handoff": "I have paused automated ordering and asked the seller to review this conversation. No order or payment decision has been made by this handoff.",
        "contact": "Please send missing delivery details on separate lines: Name: ...\nPhone: ...\nAddress: ...\nThey are stored encrypted. No order is created until a complete fresh quote is confirmed.",
        "product_info": "Current catalog (price; available units): {lines}. Availability is checked again on confirmation. Ask the seller for details not recorded in the catalog.",
        "delivery_info": "The seller must confirm delivery area, fee and estimated arrival. No courier or delivery promise has been booked by this reply.",
        "new_order": "New order started. Send the product, quantity and PREPAID or COD. Previous orders are unchanged; a fresh quote and confirmation are required.",
        "order": "Simulated order recorded: {order}. Payment verification and seller dispatch approval remain separate.",
        "existing": "Order already recorded: {order}. Reply 'new order' to begin another order with a fresh quote.",
        "expired": "That quote is unavailable or expired. Please send the product, quantity and payment mode again.",
        "changed": "Price, policy or stock changed. No order was created. Please request a fresh quote.",
        "cancelled": "Quote cancelled. No order was created.",
        "clarify": "Please specify a product, quantity, and PREPAID or COD. Catalog: {catalog}",
        "stock": "Requested stock is unavailable. Please choose another quantity or product.",
        "slots": "Please specify quantity and payment mode: PREPAID or COD.",
        "quote": "Simulated quote: {lines}. Total Rs {total}. Payment: {mode}. Offered discount: {discount}%. Reply: confirm {token}. Expires in 10 minutes. No payment verified or stock reserved yet.",
    },
    "roman_ur": {
        "handoff": "Automated ordering rok di hai aur seller se is guftagu ka jaiza lene ko kaha hai. Is handoff se koi order ya payment ka faisla nahin hua.",
        "contact": "Delivery ki tafseel alag lines par bhejein: Naam: ...\nPhone: ...\nPata: ...\nTafseel encrypted rahegi. Mukammal naye quote ki tasdeeq se pehle order nahin banega.",
        "product_info": "Maujooda catalog (qeemat; dastiyab units): {lines}. Tasdeeq par stock dobara check hoga. Mazeed tafseel seller se poochein.",
        "delivery_info": "Delivery area, fees aur waqt seller se confirm karein. Is jawab se courier book ya delivery ka wada nahin hua.",
        "new_order": "Naya order shuru hua. Product, quantity aur PREPAID ya COD batayein. Purane orders tabdeel nahin honge; naya quote aur tasdeeq zaroori hain.",
        "order": "Simulated order darj ho gaya: {order}. Payment ki tasdeeq aur seller ki dispatch manzoori alag zaroori hain.",
        "existing": "Order pehle darj ho chuka hai: {order}. Agle order ke liye nayi guftagu shuru karein.",
        "expired": "Yeh quote dastiyab nahin ya expire ho gaya. Product, quantity aur payment mode dobara bhejein.",
        "changed": "Qeemat, policy ya stock badal gaya. Koi order nahin bana. Naya quote mangwayein.",
        "cancelled": "Quote cancel ho gaya. Koi order nahin bana.",
        "clarify": "Product, quantity aur PREPAID ya COD batayein. Catalog: {catalog}",
        "stock": "Itna stock dastiyab nahin. Doosri quantity ya product chunein.",
        "slots": "Kitni quantity chahiye, aur PREPAID ya COD?",
        "quote": "Simulated quote: {lines}. Kul Rs {total}. Payment: {mode}. Manzoor discount: {discount}%. Jawab dein: confirm {token}. 10 minute mein expire hoga. Abhi payment verify ya stock reserve nahin hua.",
    },
    "ur": {
        "handoff": "خودکار آرڈر روک کر فروخت کنندہ سے گفتگو کا جائزہ لینے کو کہا ہے۔ اس مرحلے سے کوئی آرڈر یا ادائیگی کا فیصلہ نہیں ہوا۔",
        "contact": "ڈیلیوری کی تفصیلات الگ سطروں میں بھیجیں: نام: ...\nفون: ...\nپتہ: ...\nتفصیلات محفوظ طور پر رکھی جائیں گی۔ مکمل نئی قیمت کی تصدیق سے پہلے آرڈر نہیں بنے گا۔",
        "product_info": "موجودہ کیٹلاگ (قیمت؛ دستیاب تعداد): {lines}۔ تصدیق پر اسٹاک دوبارہ چیک ہوگا۔ دیگر تفصیلات فروخت کنندہ سے پوچھیں۔",
        "delivery_info": "ڈیلیوری کا علاقہ، فیس اور متوقع وقت فروخت کنندہ سے تصدیق کریں۔ اس جواب سے کوریئر بک نہیں ہوا۔",
        "new_order": "نیا آرڈر شروع ہو گیا۔ پروڈکٹ، تعداد اور PREPAID یا COD بتائیں۔ پچھلے آرڈر برقرار ہیں؛ نئی قیمت اور تصدیق ضروری ہے۔",
        "order": "آزمائشی آرڈر درج ہو گیا: {order}۔ ادائیگی کی تصدیق اور فروخت کنندہ کی روانگی کی منظوری الگ ضروری ہیں۔",
        "existing": "آرڈر پہلے درج ہو چکا ہے: {order}۔ اگلے آرڈر کے لیے نئی گفتگو شروع کریں۔",
        "expired": "یہ پیشکش دستیاب نہیں یا ختم ہو گئی ہے۔ چیز، تعداد اور ادائیگی کا طریقہ دوبارہ بھیجیں۔",
        "changed": "قیمت، پالیسی یا اسٹاک بدل گیا۔ کوئی آرڈر نہیں بنا۔ نئی پیشکش طلب کریں۔",
        "cancelled": "پیشکش منسوخ ہو گئی۔ کوئی آرڈر نہیں بنا۔",
        "clarify": "چیز، تعداد اور PREPAID یا COD بتائیں۔ فہرست: {catalog}",
        "stock": "اتنا اسٹاک دستیاب نہیں۔ دوسری تعداد یا چیز منتخب کریں۔",
        "slots": "تعداد اور ادائیگی کا طریقہ PREPAID یا COD بتائیں۔",
        "quote": "آزمائشی پیشکش: {lines}۔ کل Rs {total}۔ ادائیگی: {mode}۔ منظور شدہ رعایت: {discount}%۔ جواب دیں: confirm {token}۔ دس منٹ میں ختم ہو گی۔ ابھی ادائیگی کی تصدیق یا اسٹاک محفوظ نہیں ہوا۔",
    },
}


def sales_copy(language: str, key: str, **fields: str) -> str:
    return COPY.get(language, COPY["en"])[key].format(**fields)
