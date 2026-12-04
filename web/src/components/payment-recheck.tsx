import { TranslatedText } from "./translated-text";
import { useState } from "react";
import type { OrderView, PaymentClaim, RunAccepted } from "../lib/contracts";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { useLanguage } from "../lib/i18n";
import { errorMessage } from "../lib/api";
import { money } from "../lib/money";
import { Button } from "./ui/button";
import { JobStatus } from "./job-status";
import { ResourceState } from "./common";
import { ClaimReview } from "./claim-review";

type Finding = {
  id: string;
  claim_id: string;
  order_id: string;
  evidence_version: number;
  ts: string;
  explanations: string[];
};
const noFindings: Finding[] = [];

export function PaymentRecheck({
  order,
  claimId,
  onReviewed = () => {},
}: {
  order: OrderView;
  claimId: string;
  onReviewed?: () => void;
}) {
  const { session, trackJob } = useSession();
  const online = useOnline();
  const { t } = useLanguage();
  const claim = useResource<PaymentClaim | null>(
    `/claims/${encodeURIComponent(claimId)}`,
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [job, setJob] = useState("");
  const current = claim.data;
  const findings = useResource<Finding[]>(
    current &&
      current.order_id === order.id &&
      current.evidence_version === order.evidence_version
      ? `/claims/${encodeURIComponent(claimId)}/findings`
      : null,
    noFindings,
  );
  // Graphs can contain linked claims from other orders or older receipt versions.
  if (
    current &&
    (current.order_id !== order.id ||
      current.evidence_version !== order.evidence_version)
  )
    return null;

  async function investigate() {
    if (!current || !session?.api || session.preview || !online || busy) return;
    setBusy(true);
    setError("");
    try {
      const latest = await session.api.request<PaymentClaim>(
        `/claims/${encodeURIComponent(claimId)}`,
      );
      if (
        latest.order_id !== order.id ||
        latest.evidence_version !== order.evidence_version
      )
        throw new Error("Payment evidence changed. Refresh this order.");
      const accepted = await session.api.request<RunAccepted>(
        `/claims/${encodeURIComponent(claimId)}/reinvestigate`,
        { method: "POST", body: { expected_version: latest.version ?? 1 } },
      );
      trackJob(accepted.run_id);
      setJob(accepted.run_id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface detail-section">
      <h2>{t("Check payment against merchant records")}</h2>
      <ResourceState
        loading={claim.loading}
        error={claim.error}
        retry={claim.refresh}
      >
        {current && (
          <>
            <p>
              <TranslatedText text={"Receipt claim:"} trailing />
              <bdi>{money(current.amount_paisa)}</bdi>
            </p>
            <p className="muted">
              <TranslatedText text={"Payment timestamp:"} trailing />
              <bdi>{current.ts}</bdi>
            </p>
            {current.reviewed_from && (
              <p className="muted">
                <TranslatedText text={"Reviewed from claim"} trailing />
                <bdi>{current.reviewed_from}</bdi>
                {current.reviewed_by ? ` by ${current.reviewed_by}` : ""}.
              </p>
            )}
            {current.advisory_hold && (
              <p className="form-error">
                <TranslatedText
                  text={
                    "Receipt extraction raised a review flag. Matching records alone cannot clear this hold."
                  }
                />
              </p>
            )}
            {current.advisory_hold &&
              !current.reviewed_from &&
              current.sender_source === "model" &&
              order.status === "HELD" && (
                <ClaimReview
                  order={order}
                  claim={current}
                  onReviewed={onReviewed}
                />
              )}
            <ResourceState
              loading={findings.loading}
              error={findings.error}
              retry={findings.refresh}
            >
              {[...(findings.data ?? [])]
                .filter(
                  (finding) =>
                    finding.claim_id === claimId &&
                    finding.order_id === order.id &&
                    finding.evidence_version === order.evidence_version,
                )
                .sort(
                  (a, b) =>
                    b.ts.localeCompare(a.ts) || b.id.localeCompare(a.id),
                )
                .slice(0, 1)
                .map((finding) => (
                  <div key={finding.id}>
                    {finding.explanations.map((explanation, index) => (
                      <p className="muted" key={index}>
                        {explanation}
                      </p>
                    ))}
                  </div>
                ))}
            </ResourceState>
            <p className="muted">
              <TranslatedText
                text={
                  "After confirming a matching merchant import, request another investigation. This does not approve dispatch."
                }
              />
            </p>
            <Button
              onClick={investigate}
              disabled={busy || !online || !!session?.preview}
            >
              {busy ? "Submitting..." : t("Recheck payment")}
            </Button>
          </>
        )}
      </ResourceState>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {job && <JobStatus key={job} id={job} />}
    </section>
  );
}
