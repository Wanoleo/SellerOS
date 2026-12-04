import { TranslatedText } from "./translated-text";
import { Clock3 } from "lucide-react";
import { useState } from "react";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { describeJobErrorCode, useLanguage } from "../lib/i18n";
import { errorMessage } from "../lib/api";
import type { JobStatusView } from "../lib/contracts";
import { useResource } from "../lib/resource";
import { ResourceState } from "./common";
import { Button } from "./ui/button";

const kindTitles: Record<string, string> = {
  extract_receipt: "Receipt field extraction",
  investigate_claim: "Payment record investigation",
  sales_message: "Simulated sales conversation",
  transcribe_voice: "Voice note transcription",
};

export function JobStatus({ id }: { id: string }) {
  const { session } = useSession();
  const online = useOnline();
  const { t } = useLanguage();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const result = useResource<JobStatusView | null>(
    `/jobs/${encodeURIComponent(id)}`,
    null,
  );

  async function cancel() {
    if (!session?.api || !result.data || !confirmed || busy || !online) return;
    setBusy(true);
    setError("");
    try {
      await session.api.request(`/jobs/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
        body: { expected_version: result.data.version },
      });
      setConfirmed(false);
      result.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const errorExplanation = describeJobErrorCode(result.data?.error_code);

  return (
    <section className="job-status">
      <div className="section-heading">
        <h3>
          <Clock3 size={15} /> {t("Background task")}
        </h3>
        <Button size="small" variant="outline" onClick={result.refresh}>
          {t("Refresh status")}
        </Button>
      </div>
      <ResourceState
        loading={result.loading}
        error={result.error}
        retry={result.refresh}
      >
        {result.data && (
          <>
            <p>
              <strong>
                {kindTitles[result.data.kind] ??
                  result.data.kind.replaceAll("_", " ")}
              </strong>{" "}
              · <span>{result.data.status.replaceAll("_", " ")}</span>
            </p>
            <p className="muted">
              <bdi>{id}</bdi> · {result.data.attempts}{" "}
              <TranslatedText text={"attempt(s)"} leading />
            </p>
            {result.data.error_code && (
              <p role="alert" className="form-error">
                {errorExplanation ?? result.data.error_code} (
                <bdi>{result.data.error_code}</bdi>)
              </p>
            )}
            <p className="muted">
              {result.data.status === "succeeded"
                ? "Task completed. Open the related order or conversation to review its result. Payment verification and dispatch remain separate."
                : result.data.status === "waiting_human"
                  ? "This task needs your review before it can continue."
                  : result.data.status === "failed"
                    ? "Task failed. Review the reason above before submitting new work."
                    : result.data.status === "cancelled"
                      ? "Task cancelled. The related order is unchanged."
                      : "Processing happens in the background. Payment verification remains a separate check."}
            </p>
            {["queued", "running", "waiting_human"].includes(
              result.data.status,
            ) && (
              <>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  <TranslatedText
                    text={
                      "Cancel this background task only. The order is not cancelled."
                    }
                  />
                </label>
                <Button
                  variant="outline"
                  disabled={!confirmed || busy || !online}
                  onClick={cancel}
                >
                  {t("Cancel background task")}
                </Button>
              </>
            )}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
          </>
        )}
      </ResourceState>
    </section>
  );
}
