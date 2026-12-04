import { OrderStatus, PaymentMode, PaymentStatus } from "../api/types";

/**
 * Human-readable display formatters so raw enum strings (e.g. "HELD", "READY_FOR_APPROVAL")
 * never leak directly into user-facing UI cards.
 */

export function formatOrderStatusLabel(status: OrderStatus): string {
  switch (status) {
    case "DRAFT":
      return "Draft";
    case "CONFIRMED":
      return "Confirmed";
    case "HELD":
      return "On hold";
    case "READY_FOR_APPROVAL":
      return "Awaiting seller approval";
    case "APPROVED":
      return "Approved for dispatch";
    case "DISPATCHED":
      return "Dispatched";
    case "DELIVERED":
      return "Delivered";
    case "CANCELLED":
      return "Cancelled";
    case "EXPIRED":
      return "Expired";
    default:
      return status;
  }
}

export function formatPaymentModeLabel(mode: PaymentMode): string {
  return mode === "PREPAID" ? "Prepaid" : "Cash on delivery";
}

export function formatPaymentStatusShort(status: PaymentStatus): string {
  switch (status) {
    case "VERIFIED":
      return "Payment verified";
    case "CONFLICT":
      return "Payment conflict";
    case "REJECTED":
      return "Rejected";
    case "NOT_REQUIRED":
      return "COD";
    case "AWAITING":
      return "Awaiting payment";
    case "CLAIMED":
      return "Claim recorded";
    case "UNVERIFIED":
      return "Needs merchant match";
    default:
      return "Needs review";
  }
}

export function formatOrderCode(id: string): string {
  return `\u2066#${id.length > 12 ? id.slice(0, 8).toUpperCase() : id}\u2069`;
}

export function handoffReasonLabel(
  reason: string | null | undefined,
  locale: "en" | "ur" = "en",
): string {
  if (!reason) return "";
  const urMap: Record<string, string> = {
    uncertain: "کم اعتماد یا مبہم پیغام — سیلر کا جائزہ درکار ہے",
    policy: "پالیسی یا قیمت کی حد — سیلر کا فیصلہ درکار ہے",
    abuse: "حفاظتی اصول فعال — خودکار جواب روک دیا گیا",
    requested: "گاہک نے انسان سے بات کرنے کی درخواست کی",
    seller: "سیلر نے خود گفتگو سنبھالی",
  };
  const enMap: Record<string, string> = {
    uncertain: "Uncertain message — seller review requested",
    policy: "Policy or pricing boundary — seller decision needed",
    abuse: "Safety boundary triggered — automation paused",
    requested: "Customer requested a human seller",
    seller: "Seller took over manually",
  };
  return (locale === "ur" ? urMap[reason] : enMap[reason]) ?? reason;
}

export function describeJobErrorCode(
  code: string | null | undefined,
  locale: "en" | "ur" = "en",
): string {
  if (!code) return "";
  const enMap: Record<string, string> = {
    unreadable_receipt:
      "Receipt image could not be read clearly. Open Payment Review to inspect the image and enter fields manually.",
    low_confidence:
      "Extracted fields had low confidence. Review and confirm against the original receipt or voice note.",
    model_invalid_output:
      "Extractor returned incomplete structured data. Review the original evidence directly.",
    duplicate_reference:
      "This payment reference is already linked to another claim. Check Payment Review for conflicts.",
    unverified_payment:
      "Receipt recorded, but no confirmed merchant bank/SMS record matched yet. Import or confirm a merchant record.",
    missing_fields:
      "Required payment fields were missing from the receipt. Review the image in Payment Review.",
    conflict:
      "Conflicting payment evidence detected across orders. Owner review is required before dispatch.",
    uncertain_transcript:
      "Voice note transcript had low confidence. Review the conversation and reply manually if needed.",
    ambiguous_product_photo:
      "Product photo matched multiple or uncertain catalog items. Confirm product and quantity with the customer.",
    human_handoff:
      "Automated assistant paused and handed the conversation to you for review.",
    missing_evidence:
      "Referenced evidence file was not found in seller storage.",
    invalid_order_state:
      "Order state changed before this background task could apply.",
    invalid_audio:
      "Audio file did not match mono 16-bit PCM WAV requirements (<=30s, <=1 MiB).",
    transcription_unavailable:
      "Speech transcription service was temporarily unavailable. Retry or type the message.",
    extraction_unavailable:
      "Receipt extraction service was temporarily unavailable. Retry or review manually.",
    sales_unavailable:
      "Automated sales reply service was temporarily unavailable. You can take over and reply directly.",
    version_conflict:
      "Record version changed while processing. Refresh to see the latest server state.",
    lease_expired:
      "Background worker timed out before finishing. Refresh or retry if needed.",
    internal_error:
      "Unexpected server error occurred while running this background task.",
  };
  const urMap: Record<string, string> = {
    unreadable_receipt:
      "رسید واضح طور پر پڑھی نہیں جا سکی۔ ادائیگی کے جائزے میں اصل تصویر دیکھ کر تفصیل درج کریں۔",
    low_confidence:
      "خودکار اخذ کردہ معلومات کا اعتماد کم ہے۔ اصل رسید یا وائس نوٹ سے تصدیق کریں۔",
    model_invalid_output:
      "خودکار نتیجہ نامکمل تھا۔ براہ کرم اصل شواہد کا خود جائزہ لیں۔",
    duplicate_reference:
      "یہ ٹرانزیکشن ریفرنس کسی دوسرے دعوے میں بھی موجود ہے۔ تضاد کی جانچ کریں۔",
    unverified_payment:
      "رسید درج ہو چکی ہے مگر تصدیق شدہ بینک یا ایس ایم ایس ریکارڈ ابھی نہیں ملا۔ مرچنٹ ریکارڈ تصدیق کریں۔",
    missing_fields:
      "رسید میں ضروری معلومات نامکمل تھیں۔ ادائیگی کے جائزے میں تصویر چیک کریں۔",
    conflict:
      "ادائیگی کے شواہد میں تضاد پایا گیا۔ ڈسپیچ سے پہلے مالک کا جائزہ ضروری ہے۔",
    uncertain_transcript:
      "وائس نوٹ کی تحریر کم اعتماد تھی۔ گفتگو دیکھ کر خود جواب دیں۔",
    ambiguous_product_photo:
      "پروڈکٹ تصویر سے ایک سے زائد یا غیر واضح آئٹمز ملے۔ گاہک سے تصدیق کریں۔",
    human_handoff:
      "خودکار معاون نے گفتگو آپ کے جائزے کے لیے روک دی ہے۔",
    missing_evidence: "مطلوبہ شواہد کی فائل اسٹوریج میں نہیں ملی۔",
    invalid_order_state: "یہ کام مکمل ہونے سے پہلے آرڈر کی حالت بدل چکی تھی۔",
    invalid_audio:
      "آڈیو فارمیٹ درست نہیں (16-bit mono PCM WAV، زیادہ سے زیادہ 30 سیکنڈ اور 1 MiB درکار ہے)۔",
    transcription_unavailable:
      "آواز سے تحریر کی سہولت عارضی طور پر دستیاب نہیں۔ دوبارہ کوشش کریں۔",
    extraction_unavailable:
      "رسید پڑھنے کی سہولت عارضی طور پر دستیاب نہیں۔ دستی جائزہ لیں۔",
    sales_unavailable:
      "خودکار سیلز جواب دستیاب نہیں ہو سکا۔ آپ خود گفتگو سنبھال سکتے ہیں۔",
    version_conflict:
      "کارروائی کے دوران ریکارڈ اپ ڈیٹ ہو گیا۔ تازہ حالت کے لیے ریفریش کریں۔",
    lease_expired: "بیک گراؤنڈ کام کا وقت ختم ہو گیا۔ تازہ حالت چیک کریں۔",
    internal_error: "بیک گراؤنڈ ٹاسک کے دوران غیر متوقع سرور خرابی پیش آئی۔",
  };
  return (
    (locale === "ur" ? urMap[code] : enMap[code]) ?? code.replace(/_/g, " ")
  );
}
