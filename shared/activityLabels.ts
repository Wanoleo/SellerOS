// Fixed narration of recorded steps, never private model reasoning.
const labels: Record<string, readonly [string, string]> = {
  "job.queued": ["Work accepted and queued for a worker.", "کام قبول کر کے ورکر کی قطار میں رکھ دیا گیا۔"],
  "job.started": ["A worker is processing this accepted task.", "ورکر قبول شدہ کام پر کارروائی کر رہا ہے۔"],
  "job.waiting_human": ["Seller review is required before proceeding.", "آگے بڑھنے سے پہلے فروخت کنندہ کا جائزہ ضروری ہے۔"],
  "ai.sales_tool_requested": ["Gemini is reading the request; code controls price, stock and confirmation.", "Gemini درخواست پڑھ رہا ہے؛ قیمت، اسٹاک اور تصدیق کوڈ کے اختیار میں ہیں۔"],
  "ai.sales_tool_returned": ["Sales observations returned for deterministic validation.", "فروخت کی تفصیلات کوڈ کی جانچ کے لیے موصول ہو گئیں۔"],
  "ai.sales_tool_denied": ["Sales extraction was rejected safely; review the task.", "فروخت کی تفصیلات مسترد ہوئیں؛ کام کا جائزہ لیں۔"],
  "ai.receipt_tool_requested": ["Gemini is reading receipt fields; a screenshot cannot verify payment.", "Gemini رسید پڑھ رہا ہے؛ اسکرین شاٹ ادائیگی کی تصدیق نہیں کرتا۔"],
  "ai.receipt_tool_returned": ["Receipt observations returned; merchant matching and allocation are still required.", "رسید کی تفصیلات موصول ہوئیں؛ مرچنٹ مطابقت اور رقم کی تخصیص ضروری ہیں۔"],
  "ai.receipt_tool_denied": ["Receipt extraction was rejected safely; review the evidence.", "رسید کی تفصیلات مسترد ہوئیں؛ ثبوت کا جائزہ لیں۔"],
  "copilot.tool_proposed": ["Reading an allowlisted report for this seller.", "اسی کاروبار کی منظور شدہ رپورٹ پڑھی جا رہی ہے۔"],
  "copilot.tool_completed": ["Code calculated the report with record citations.", "کوڈ نے ریکارڈ کے حوالوں سمیت رپورٹ بنائی۔"],
  "copilot.tool_finished": ["The read-only report is ready.", "صرف پڑھنے والی رپورٹ تیار ہے۔"],
  "copilot.tool_denied": ["Report needs review; no business state changed.", "رپورٹ کا جائزہ ضروری ہے؛ کاروباری حالت نہیں بدلی۔"],
  "payment.held": ["Payment is held pending supported merchant evidence.", "مستند مرچنٹ ثبوت تک ادائیگی روکی گئی ہے۔"],
  "payment.verified": ["Code matched merchant records and committed an allocation. Dispatch needs separate approval.", "کوڈ نے مرچنٹ ریکارڈ ملایا اور رقم مختص کی۔ روانگی کے لیے الگ منظوری ضروری ہے۔"],
  "payment.investigated": ["Evidence and rule findings were recorded.", "ثبوت اور قواعد کے نتائج درج ہوئے۔"],
  "order.confirmed": ["The order was confirmed and stock reserved by code.", "کوڈ نے آرڈر کی تصدیق کر کے اسٹاک محفوظ کیا۔"],
  "dispatch.approved": ["A human approved this order and evidence version.", "انسان نے آرڈر اور ثبوت کے اسی ورژن کو منظور کیا۔"],
  "dispatch.simulated": ["A guarded simulated shipment was recorded; no real courier was contacted.", "محفوظ نمائشی روانگی درج ہوئی؛ حقیقی کوریئر سے رابطہ نہیں ہوا۔"],
  "shipment.delivered_simulated": ["Delivery was recorded for the simulated shipment.", "نمائشی روانگی کی وصولی درج ہوئی۔"],
  "sales.quoted": ["A catalog quote is awaiting explicit customer confirmation.", "کیٹلاگ کی پیشکش خریدار کی واضح تصدیق کی منتظر ہے۔"],
  "sales.paused": ["Automation paused for seller takeover.", "انسانی کنٹرول کے لیے خودکار کارروائی رک گئی۔"],
};

export function activityExplanation(action: string, locale: string): string {
  return labels[action]?.[locale === "ur" ? 1 : 0] ?? (locale === "ur"
    ? "کارروائی درج ہو گئی؛ تفصیل کے لیے آڈٹ کھولیں۔"
    : "Action recorded; open the audit for details.");
}
