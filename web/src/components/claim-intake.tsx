import { TranslatedText } from "./translated-text";
import { useRef, useState, type FormEvent } from "react";
import type {
  ClaimRequest,
  OrderView,
  PaymentClaim,
  RunAccepted,
} from "../lib/contracts";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { errorMessage, isAmbiguous } from "../lib/api";
import { toPaisa } from "../lib/money";
import { Button } from "./ui/button";
import { JobStatus } from "./job-status";
import { AIAdvisory } from "./ai-advisory";

export function ClaimIntake({
  order,
  evidenceId,
  onRecorded,
}: {
  order: OrderView;
  evidenceId: string;
  onRecorded: () => void;
}) {
  const { session, trackJob } = useSession();
  const online = useOnline();
  const [claim, setClaim] = useState<PaymentClaim>();
  const [job, setJob] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<ClaimRequest | null>(null);
  const [receiptText, setReceiptText] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || busy || !online) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const timestamp =
        pending?.timestamp ?? String(form.get("timestamp")).trim();
      if (
        !/(Z|[+-]\d{2}:\d{2})$/i.test(timestamp) ||
        Number.isNaN(Date.parse(timestamp))
      )
        throw new Error("Enter an ISO timestamp with an explicit timezone.");
      const payload: ClaimRequest = pending ?? {
        expected_version: order.version,
        evidence_id: evidenceId,
        reference: String(form.get("reference")).trim(),
        amount_paisa: toPaisa(String(form.get("amount"))),
        timestamp,
        sender_last4: String(form.get("sender")).trim() || null,
      };
      setPending(payload);
      setClaim(
        await session.api.request<PaymentClaim>(
          `/orders/${encodeURIComponent(order.id)}/claims`,
          {
            method: "POST",
            body: payload,
          },
        ),
      );
      setPending(null);
      onRecorded();
    } catch (e) {
      setError(errorMessage(e));
      if (!isAmbiguous(e)) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  async function investigate() {
    if (!claim || !session?.api || busy || !online) return;
    setBusy(true);
    setError("");
    try {
      const accepted = await session.api.request<RunAccepted>(
        `/claims/${encodeURIComponent(claim.id)}/reinvestigate`,
        { method: "POST", body: { expected_version: claim.version ?? 1 } },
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
    <details className="manual-claim">
      <summary>
        <TranslatedText text={"Enter receipt fields manually"} />
      </summary>
      <p className="muted">
        <TranslatedText
          text={
            "These fields record a claim only. Investigation still needs matching merchant records and a running worker."
          }
        />
      </p>
      {!claim && !busy && !pending && (
        <section>
          <label>
            <TranslatedText text={"Customer receipt text"} />
            <textarea
              maxLength={3000}
              dir="auto"
              value={receiptText}
              onChange={(event) => setReceiptText(event.target.value)}
            />
          </label>
          <AIAdvisory
            task="receipt_text"
            text={receiptText}
            onResult={(value) => {
              if (
                !("merchant_record" in value) ||
                value.merchant_record !== false
              )
                return;
              const form = formRef.current;
              if (!form) return;
              const amount = BigInt(value.amount_paisa);
              const fields = {
                reference: value.reference,
                amount: `${amount / 100n}.${(amount % 100n).toString().padStart(2, "0")}`,
                timestamp: value.timestamp,
                sender: value.sender_last4 ?? "",
              };
              for (const [name, content] of Object.entries(fields)) {
                const input = form.elements.namedItem(name);
                if (input instanceof HTMLInputElement) input.value = content;
              }
              const confirmation = form.querySelector<HTMLInputElement>(
                'input[type="checkbox"]',
              );
              if (confirmation) confirmation.checked = false;
            }}
          />
        </section>
      )}
      {!claim ? (
        <form ref={formRef} className="form-stack" onSubmit={record}>
          <fieldset disabled={busy || !!pending} className="form-stack">
            <label>
              <TranslatedText text={"Transaction reference"} />
              <input name="reference" required maxLength={128} />
            </label>
            <label>
              <TranslatedText text={"Claimed amount (Rs)"} />
              <input name="amount" required inputMode="decimal" />
            </label>
            <label>
              <TranslatedText text={"Payment timestamp with timezone"} />
              <input
                name="timestamp"
                required
                placeholder="2026-12-02T14:30:00+05:00"
              />
            </label>
            <label>
              <TranslatedText text={"Sender last four digits (optional)"} />
              <input
                name="sender"
                pattern="[0-9]{4}"
                maxLength={4}
                inputMode="numeric"
              />
            </label>
            <label className="checkbox-label">
              <input type="checkbox" required />
              <TranslatedText
                text={
                  "I transcribed these fields from the receipt. This is not a payment approval."
                }
              />
            </label>
          </fieldset>
          <Button variant="outline" disabled={busy || !online}>
            {busy
              ? "Saving..."
              : pending
                ? "Retry exact payment claim"
                : "Record payment claim"}
          </Button>
        </form>
      ) : (
        <>
          <p className="import-result">
            <TranslatedText text={"Claim recorded:"} trailing />
            {claim.id}
            <TranslatedText
              text={". Payment has not been approved by this action."}
            />
          </p>
          {!job && (
            <Button disabled={busy || !online} onClick={investigate}>
              {busy ? "Submitting…" : "Investigate against merchant records"}
            </Button>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {job && <JobStatus id={job} />}
    </details>
  );
}
