import { useEffect, useRef, useState } from "react";
import type { AdvisoryAccepted, AdvisoryResult } from "../lib/contracts";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { errorMessage } from "../lib/api";
import { JobStatus } from "./job-status";
import { Button } from "./ui/button";

export type AdvisoryValue = NonNullable<AdvisoryResult["result"]>;
export type AdvisoryTask =
  "merchant_text" | "receipt_text" | "copilot" | "restock";
const paths = {
  merchant_text: "/statements/extract-text",
  receipt_text: "/claims/extract-text",
  copilot: "/copilot/ask-ai",
  restock: "/inventory/explain",
} as const;

function AdvisoryContent({
  task,
  text = "Explain computed restock recommendations",
  language,
  onResult,
  productNames,
}: {
  task: AdvisoryTask;
  text?: string;
  language?: "en" | "ur" | "roman_ur";
  onResult?: (result: AdvisoryValue) => void;
  productNames?: Record<string, string>;
}) {
  const { session } = useSession();
  const { locale } = useLanguage();
  const [accepted, setAccepted] = useState<AdvisoryAccepted | null>(null);
  const [result, setResult] = useState<AdvisoryValue | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const ur = locale === "ur";
  async function action() {
    if (!session?.api || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!accepted) {
        const value = await session.api.request<AdvisoryAccepted>(paths[task], {
          method: "POST",
          body:
            task === "restock"
              ? { language: language ?? locale }
              : { text, language: language ?? locale },
        });
        if (active.current) {
          setAccepted(value);
          setResult(null);
        }
      } else {
        const value = await session.api.request<AdvisoryResult>(
          `/advisories/${encodeURIComponent(accepted.advisory_id)}`,
        );
        if (!active.current) return;
        if (value.task !== task) throw new Error("Unexpected advisory result.");
        if (!value.ready || value.result === null)
          throw new Error(
            ur
              ? "کام ابھی جاری ہے۔ نیچے اس کی حالت دیکھیں۔"
              : "Still processing. Check the task status below, then load again.",
          );
        setResult(value.result);
        onResult?.(value.result);
      }
    } catch (err) {
      if (active.current) setError(errorMessage(err));
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return (
    <section
      className="detail-section"
      aria-label={ur ? "مصنوعی ذہانت کی مدد" : "AI assistance"}
    >
      <Button
        type="button"
        variant="outline"
        disabled={
          busy ||
          !!result ||
          !!session?.preview ||
          !text.trim() ||
          text.length > 3000
        }
        onClick={() => void action()}
      >
        {busy
          ? ur
            ? "جاری ہے…"
            : "Working…"
          : accepted
            ? ur
              ? "نتیجہ حاصل کریں"
              : "Load AI result"
            : ur
              ? "مصنوعی ذہانت سے مدد لیں"
              : "Request AI assistance"}
      </Button>
      <p className="muted">
        {ur
          ? "صرف مشورہ۔ درآمد، آرڈر اور ادائیگی کے فیصلے الگ ہیں۔"
          : "Advisory only. Import, order and payment decisions remain separate. The existing form is the deterministic fallback."}
      </p>
      {error && <p role="alert">{error}</p>}
      {accepted && <JobStatus id={accepted.run_id} />}
      {result && "explanation" in result && (
        <div role="status" dir="auto">
          <p>{result.explanation}</p>
          <ul>
            {result.items.map((item, index) => (
              <li key={index}>
                {productNames?.[String(item.product_id)] ??
                  String(item.product_id)}
                : {ur ? "تجویز کردہ مقدار" : "recommended units"}{" "}
                {String(item.recommended_quantity)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function AIAdvisory(props: Parameters<typeof AdvisoryContent>[0]) {
  const { session } = useSession();
  return (
    <AdvisoryContent
      key={`${session?.api?.seller ?? "preview"}:${props.task}:${props.text ?? ""}:${props.language ?? ""}`}
      {...props}
    />
  );
}
