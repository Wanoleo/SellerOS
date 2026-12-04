import { TranslatedText } from "./translated-text";
import { useState } from "react";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { errorMessage } from "../lib/api";
import { Button } from "./ui/button";

type Review = {
  submission_id: string;
  order_id: string;
  fields: {
    channel?: string | null;
    sender_name?: string | null;
    sender_phone?: string | null;
    receiver_name?: string | null;
    receiver_phone?: string | null;
    receiver_last4?: string | null;
    confidence_bps: Record<string, number>;
  };
};

export function ReceiptObservations({
  evidenceIds,
}: {
  evidenceIds: string[];
}) {
  const { session } = useSession();
  const { t } = useLanguage();
  const [reviews, setReviews] = useState<Review[]>();
  const [activeId, setActiveId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(id: string) {
    if (!session?.api || busy) return;
    setActiveId(id);
    setBusy(true);
    setError("");
    setReviews(undefined);
    try {
      setReviews(
        await session.api.request<Review[]>(
          `/evidence/${encodeURIComponent(id)}/observations`,
        ),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  if (!evidenceIds.length) return null;
  const uniqueIds = [...new Set(evidenceIds)];

  return (
    <details className="surface detail-section">
      <summary>{t("Extracted sender and receiver fields")}</summary>
      <p className="muted">
        {t(
          "Advisory receipt observations. These cannot prove payment. Private values are decrypted only for this authorized view.",
        )}
      </p>
      <div className="heading-actions">
        {uniqueIds.map((id) => (
          <Button
            key={id}
            variant="outline"
            disabled={busy || !!session?.preview}
            onClick={() => void load(id)}
          >
            {busy && activeId === id
              ? t("Loading…")
              : `Review receipt ${id.slice(0, 12)}`}
          </Button>
        ))}
      </div>
      {reviews?.length === 0 && (
        <p>{t("No extended observations were recorded for this receipt.")}</p>
      )}
      {reviews?.map((review) => (
        <dl key={review.submission_id}>
          {Object.entries(review.fields)
            .filter(([key, value]) => key !== "confidence_bps" && value != null)
            .map(([key, value]) => {
              const bps = review.fields.confidence_bps?.[key];
              const pct =
                typeof bps === "number" ? `${(bps / 100).toFixed(1)}%` : "—";
              const lowConfidence = typeof bps === "number" && bps < 8500;
              return (
                <div key={key}>
                  <dt>{key.replaceAll("_", " ")}</dt>
                  <dd dir="auto">
                    <bdi>{String(value)}</bdi>{" "}
                    <TranslatedText text={"· confidence"} leading />{" "}
                    <bdi>
                      {pct} ({bps ?? "—"} / 10000)
                    </bdi>
                    {lowConfidence && (
                      <>
                        {" "}
                        <span className="badge badge-amber">
                          {t("Low confidence — verify against receipt")}
                        </span>
                      </>
                    )}
                  </dd>
                </div>
              );
            })}
        </dl>
      ))}
      {error && (
        <div role="alert" className="form-error">
          <p>{error}</p>
          {activeId && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void load(activeId)}
            >
              {t("Retry")}
            </Button>
          )}
        </div>
      )}
    </details>
  );
}
