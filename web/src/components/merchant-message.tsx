import { TranslatedText } from "./translated-text";
import { useState } from "react";
import type { StatementProposal, MerchantTextPreview } from "../lib/contracts";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { toPaisa } from "../lib/money";
import { errorMessage, isAmbiguous } from "../lib/api";
import { Button } from "./ui/button";
import { AIAdvisory } from "./ai-advisory";

export function MerchantMessage({ imported }: { imported: () => void }) {
  const { session } = useSession();
  const { t } = useLanguage();
  const [text, setText] = useState("");
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState("");
  const [timestamp, setTimestamp] = useState("");
  const [sender, setSender] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [proposal, setProposal] = useState<StatementProposal>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState<object>();

  async function action(kind: "preview" | "stage" | "confirm") {
    if (!session?.api || busy) return;
    setBusy(true);
    setError("");
    setDone(false);
    try {
      if (kind === "preview") {
        const result = await session.api.request<MerchantTextPreview>(
          "/statements/preview-text",
          { method: "POST", body: { text } },
        );
        setReference(result.reference ?? "");
        const paisa =
          result.amount_paisa == null ? null : BigInt(result.amount_paisa);
        setAmount(
          paisa === null
            ? ""
            : `${paisa / 100n}.${(paisa % 100n).toString().padStart(2, "0")}`,
        );
        setTimestamp(result.timestamp ?? "");
        setSender(result.sender_last4 ?? "");
        setWarnings(result.warnings);
      } else if (kind === "stage") {
        if (
          !/(Z|[+-]\d{2}:\d{2})$/i.test(timestamp) ||
          !Number.isFinite(Date.parse(timestamp))
        )
          throw new Error(
            "Enter the payment's actual ISO timestamp with timezone. Never substitute the current time.",
          );
        if (!reference.trim() || (sender && !/^\d{4}$/.test(sender)))
          throw new Error("Check reference and sender last four digits.");
        const body = pending ?? {
          source: "sms",
          rows: [
            {
              reference: reference.trim(),
              amount_paisa: toPaisa(amount),
              timestamp,
              sender_last4: sender || null,
            },
          ],
        };
        setPending(body);
        setProposal(
          await session.api.request<StatementProposal>(
            "/statements/proposals",
            { method: "POST", body },
          ),
        );
        setPending(undefined);
        setConfirmed(false);
        setText("");
      } else if (proposal && confirmed) {
        await session.api.request(
          `/statements/${encodeURIComponent(proposal.id)}/confirm`,
          { method: "POST", body: { expected_version: proposal.version ?? 1 } },
        );
        setDone(true);
        setProposal(undefined);
        setConfirmed(false);
        setReference("");
        setAmount("");
        setTimestamp("");
        setSender("");
        setWarnings([]);
        imported();
      }
    } catch (cause) {
      setError(errorMessage(cause));
      if (!isAmbiguous(cause)) setPending(undefined);
    } finally {
      setBusy(false);
    }
  }

  const locked = busy || !!proposal || !!pending;
  return (
    <section className="surface detail-section">
      <h2>{t("Merchant SMS or wallet message")}</h2>
      {!locked && (
        <AIAdvisory
          key={text}
          task="merchant_text"
          text={text}
          onResult={(result) => {
            if (!("rows" in result)) return;
            const row = result.rows[0];
            if (!row) return;
            setReference(row.reference ?? "");
            setAmount(
              row.amount_paisa == null
                ? ""
                : `${BigInt(row.amount_paisa) / 100n}.${(BigInt(row.amount_paisa) % 100n).toString().padStart(2, "0")}`,
            );
            setTimestamp(row.timestamp ?? "");
            setSender(row.sender_last4 ?? "");
            setWarnings(result.warnings);
          }}
        />
      )}
      <p className="muted">
        <TranslatedText
          text={
            "Paste your own merchant credit notification. Preview only extracts explicit fields; it never imports a record or verifies payment. Correct missing fields, then review and confirm."
          }
        />
      </p>
      <div className="form-stack">
        <label>
          <TranslatedText text={"Merchant message"} />
          <textarea
            dir="auto"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={4000}
            rows={4}
            disabled={locked || !!session?.preview}
          />
        </label>
        <Button
          variant="outline"
          disabled={!text.trim() || locked || !!session?.preview}
          onClick={() => void action("preview")}
        >
          {t(busy ? "Loading…" : "Preview fields")}
        </Button>
        {!!warnings.length && (
          <p role="status">
            <TranslatedText text={"Review required:"} />{" "}
            {warnings.map((value) => value.replaceAll("_", " ")).join("; ")}
            <TranslatedText
              text={
                ". Confirm that this is a credit, not a debit or balance notification."
              }
            />
          </p>
        )}
        <label>
          <TranslatedText text={"Transaction reference"} />
          <input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            maxLength={128}
            disabled={locked}
          />
        </label>
        <label>
          <TranslatedText text={"Amount received (PKR)"} />
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            disabled={locked}
          />
        </label>
        <label>
          <TranslatedText
            text={"Actual payment timestamp, including timezone"}
          />
          <input
            value={timestamp}
            onChange={(event) => setTimestamp(event.target.value)}
            placeholder="2026-12-04T10:00:00+05:00"
            disabled={locked}
          />
        </label>
        <label>
          <TranslatedText text={"Sender last four digits (optional)"} />
          <input
            value={sender}
            onChange={(event) => setSender(event.target.value)}
            inputMode="numeric"
            maxLength={4}
            disabled={locked}
          />
        </label>
        {!proposal && (
          <Button
            disabled={
              busy || !reference || !amount || !timestamp || !!session?.preview
            }
            onClick={() => void action("stage")}
          >
            {t(
              busy
                ? "Submitting…"
                : pending
                  ? "Retry same proposal"
                  : "Stage reviewed fields",
            )}
          </Button>
        )}
        {proposal && (
          <>
            <p>
              <TranslatedText text={"Proposal"} trailing />
              <bdi>{proposal.id}</bdi>
              <TranslatedText
                text={
                  ". These records are not authoritative until you confirm."
                }
              />
            </p>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                disabled={busy}
              />
              <TranslatedText
                text={
                  "I checked the reference, received amount and actual timestamp against my own merchant records and authorize this import."
                }
              />
            </label>
            <div className="heading-actions">
              <Button
                disabled={!confirmed || busy}
                onClick={() => void action("confirm")}
              >
                {t(busy ? "Submitting…" : "Confirm merchant record")}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setProposal(undefined);
                  setConfirmed(false);
                }}
              >
                {t("Edit staged fields")}
              </Button>
            </div>
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p className="success-banner" role="status">
            <TranslatedText
              text={
                "Merchant record confirmed. Matching claims can be investigated; dispatch still requires your separate approval."
              }
            />
          </p>
        )}
      </div>
    </section>
  );
}
