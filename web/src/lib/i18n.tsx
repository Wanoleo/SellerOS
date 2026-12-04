import { urduCopy as ur } from "../../../shared/urdu";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

const handoffReasonsEn: Record<string, string> = {
  uncertain: "Handoff reason: uncertain customer request",
  policy: "Policy or pricing boundary — seller decision needed",
  abuse: "Handoff reason: safety or abuse guard triggered",
  requested: "Handoff reason: customer requested a human seller",
  seller: "Handoff reason: seller paused automation",
};

const jobErrorsEn: Record<string, string> = {
  receipt_fields_missing:
    "Some receipt fields could not be read automatically. Review the receipt image and enter or confirm fields manually.",
  receipt_fields_invalid:
    "Extracted receipt values failed validation. Verify the reference, amount, and timestamp against the receipt.",
  sales_catalog_limit:
    "Automated quoting paused because more than 20 active products exist. Take over the conversation to quote manually.",
  sales_response_invalid:
    "Automated reply could not be validated safely. Review the conversation and reply manually if needed.",
  ai_response_size:
    "Model response exceeded the safe size limit. Review manually.",
  ai_response_incomplete:
    "Model response was incomplete. Review manually or retry.",
  ai_response_parts:
    "Model returned an unsupported response format. Review manually.",
  ai_response_malformed:
    "Model output was malformed and rejected by schema checks. Review manually.",
  ai_budget_exhausted:
    "Daily AI extraction budget is exhausted for this workspace. Use manual entry or owner review.",
  voice_fields_invalid:
    "Voice note could not be transcribed cleanly. Ask for a clearer clip or text message.",
  dependency_unavailable:
    "AI or storage service is temporarily unavailable. Check worker status and retry later.",
  handler_unavailable:
    "No worker handler is configured for this task in the current environment.",
  attempts_exhausted:
    "Task stopped after maximum retry attempts. Refresh the record before taking action.",
  deadline_exceeded:
    "Task timed out before finishing. Refresh the record to check current state.",
  needs_human: "Human seller review is required before proceeding.",
};

export function handoffReasonLabel(
  reason: string | null | undefined,
  locale: "en" | "ur" = "en",
): string | null {
  if (!reason) return null;
  if (locale === "ur")
    return (
      (
        {
          uncertain: "درخواست واضح نہیں؛ فروخت کنندہ جائزہ لے",
          policy: "قیمت یا پالیسی کی حد؛ فروخت کنندہ فیصلہ کرے",
          abuse: "حفاظتی جائزہ درکار ہے",
          requested: "گاہک نے انسانی مدد مانگی ہے",
          seller: "فروخت کنندہ نے خودکار گفتگو روک دی ہے",
        } as Record<string, string>
      )[reason] ?? "انسانی جائزہ درکار ہے"
    );
  return (
    handoffReasonsEn[reason] ?? `Handoff reason: ${reason.replaceAll("_", " ")}`
  );
}

export function describeJobErrorCode(
  code: string | null | undefined,
): string | null {
  if (!code) return null;
  return jobErrorsEn[code] ?? `Task diagnostic: ${code.replaceAll("_", " ")}`;
}

type Locale = "en" | "ur";
const Context = createContext<{
  locale: Locale;
  toggle: () => void;
  t: (text: string) => string;
}>({ locale: "en", toggle() {}, t: (text) => text });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>("en");
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ur" ? "rtl" : "ltr";
  }, [locale]);
  return (
    <Context.Provider
      value={{
        locale,
        toggle: () => setLocale((v) => (v === "en" ? "ur" : "en")),
        t: (text) => (locale === "ur" ? (ur[text] ?? text) : text),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export const useLanguage = () => useContext(Context);
