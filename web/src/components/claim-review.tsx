import { TranslatedText } from "./translated-text";
import { useEffect, useState, type FormEvent } from "react";
import type {
  ClaimReviewRequest,
  OrderView,
  PaymentClaim,
} from "../lib/contracts";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { useLanguage } from "../lib/i18n";
import { errorMessage, isAmbiguous } from "../lib/api";
import { toPaisa } from "../lib/money";
import { Button } from "./ui/button";

export function ClaimReview({
  order,
  claim,
  onReviewed,
}: {
  order: OrderView;
  claim: PaymentClaim;
  onReviewed: () => void;
}) {
  const { session } = useSession();
  const online = useOnline();
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState<ClaimReviewRequest | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  async function view() {
    if (!session?.api || session.preview || busy || !online) return;
    setBusy(true);
    setError("");
    try {
      const blob = await session.api.request<Blob>(
        `/evidence/${encodeURIComponent(claim.evidence_id)}/content`,
        { response: "blob" },
      );
      setUrl(URL.createObjectURL(blob));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || session.preview || busy || !online || saved) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (!pending && form.get("confirmed") !== "on")
        throw new Error(
          "Confirm that you checked the receipt fields before recording review.",
        );
      const timestamp =
        pending?.timestamp ?? String(form.get("timestamp")).trim();
      if (
        !/(Z|[+-]\d{2}:\d{2})$/i.test(timestamp) ||
        Number.isNaN(Date.parse(timestamp))
      )
        throw new Error("Enter an ISO timestamp with an explicit timezone.");
      const payload: ClaimReviewRequest = pending ?? {
        expected_version: claim.version ?? 1,
        expected_order_version: order.version,
        reference: String(form.get("reference")).trim(),
        amount_paisa: toPaisa(String(form.get("amount"))),
        timestamp,
        sender_last4: String(form.get("sender")).trim() || null,
        reason: String(form.get("reason")).trim(),
        confirmed: true,
      };
      setPending(payload);
      await session.api.request<PaymentClaim>(
        `/claims/${encodeURIComponent(claim.id)}/review`,
        { method: "POST", body: payload },
      );
      setPending(null);
      setSaved(true);
      onReviewed();
    } catch (e) {
      setError(errorMessage(e));
      if (!isAmbiguous(e)) setPending(null);
    } finally {
      setBusy(false);
    }
  }

  if (saved)
    return (
      <p role="status">
        <TranslatedText
          text={
            "Reviewed claim recorded. The original extraction is preserved. Refresh the order after the worker completes its investigation."
          }
        />
      </p>
    );

  return (
    <details>
      <summary>{t("Owner review: confirm or correct receipt fields")}</summary>
      <p className="muted">
        <TranslatedText
          text={
            "Compare the receipt with your merchant records. This creates a new human-reviewed claim and preserves the flagged extraction. Matching and allocation checks still apply; dispatch needs separate approval."
          }
        />
      </p>
      {claim.sender_confidence_bps != null && (
        <p className="muted">
          <TranslatedText text={"Extracted sender confidence:"} />{" "}
          <bdi>
            {(claim.sender_confidence_bps / 100).toFixed(1)}% (
            {claim.sender_confidence_bps} / 10000)
          </bdi>
          {claim.sender_confidence_bps < 8500 && (
            <>
              {" "}
              <span className="badge badge-amber">
                {t("Low confidence — verify against receipt")}
              </span>
            </>
          )}
        </p>
      )}
      <p className="muted">
        <TranslatedText text={"Claim version"} trailing />
        {claim.version ?? 1}{" "}
        <TranslatedText text={"· Order version"} leading trailing />
        {order.version}
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={busy || !online || !!session?.preview}
        onClick={view}
      >
        {t("View original receipt")}
      </Button>
      {url && (
        <img src={url} alt="Original normalized receipt for owner review" />
      )}
      <form className="form-stack" onSubmit={submit}>
        <fieldset
          disabled={busy || !!pending || !!session?.preview}
          className="form-stack"
        >
          <label>
            <TranslatedText text={"Reviewed transaction reference"} />
            <input name="reference" required maxLength={128} />
          </label>
          <label>
            <TranslatedText text={"Reviewed amount (Rs)"} />
            <input
              name="amount"
              required
              inputMode="decimal"
              defaultValue={`${Math.trunc(claim.amount_paisa / 100)}.${String(claim.amount_paisa % 100).padStart(2, "0")}`}
            />
          </label>
          <label>
            <TranslatedText text={"Reviewed payment timestamp with timezone"} />
            <input name="timestamp" required defaultValue={claim.ts} />
          </label>
          <label>
            <TranslatedText
              text={"Reviewed sender last four digits (optional)"}
            />
            <input
              name="sender"
              pattern="[0-9]{4}"
              maxLength={4}
              defaultValue={claim.sender_last4 ?? ""}
            />
          </label>
          <label>
            <TranslatedText text={"Review reason"} />
            <textarea name="reason" required maxLength={1000} />
          </label>
          <label className="checkbox-label">
            <input name="confirmed" type="checkbox" required />
            <TranslatedText
              text={
                "I checked these fields against the receipt and merchant records. This is not payment verification or dispatch approval."
              }
            />
          </label>
        </fieldset>
        <Button disabled={busy || !online || !!session?.preview}>
          {busy
            ? "Recording review..."
            : pending
              ? t("Retry exact review")
              : t("Record reviewed claim")}
        </Button>
      </form>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </details>
  );
}
