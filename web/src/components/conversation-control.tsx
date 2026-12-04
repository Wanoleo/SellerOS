import { useState } from "react";
import type { ConversationView } from "../lib/contracts";
import { useSession } from "../lib/session";
import { handoffReasonLabel, useLanguage } from "../lib/i18n";
import { errorMessage, isAmbiguous } from "../lib/api";
import { Button } from "./ui/button";

type ConversationWithHandoff = ConversationView & {
  handoff_reason?:
    "uncertain" | "policy" | "abuse" | "requested" | "seller" | null;
};

export function ConversationControl({
  conversation,
  refresh,
}: {
  conversation: ConversationView;
  refresh: () => void;
}) {
  const { session } = useSession();
  const { t, locale } = useLanguage();
  const [reason, setReason] = useState("");
  const [text, setText] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState<{
    kind: "reply" | "takeover";
    path: string;
    body: object;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const handoffReason = handoffReasonLabel(
    (conversation as ConversationWithHandoff).handoff_reason,
    locale,
  );

  async function submit(reply: boolean) {
    if (!session?.api || busy) return;
    const payload = pending ?? {
      kind: reply ? ("reply" as const) : ("takeover" as const),
      path: `/conversations/${encodeURIComponent(conversation.id)}/${reply ? "reply" : "takeover"}`,
      body: reply
        ? { expected_version: conversation.version, text, confirmed }
        : {
            expected_version: conversation.version,
            enabled: !conversation.human_takeover,
            reason,
          },
    };
    setPending(payload);
    setBusy(true);
    setError("");
    setDone("");
    try {
      await session.api.request(payload.path, {
        method: "POST",
        body: payload.body,
      });
      setPending(null);
      setText("");
      setReason("");
      setConfirmed(false);
      setDone(
        payload.kind === "reply"
          ? t("Seller reply recorded.")
          : t("Control state updated."),
      );
      refresh();
    } catch (cause) {
      setError(errorMessage(cause));
      if (!isAmbiguous(cause)) {
        setPending(null);
        refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const locked = busy || !!pending;
  return (
    <section className="message-intake form-stack">
      <div className="section-heading">
        <h3>{t("Conversation control")}</h3>
        {conversation.human_takeover && (
          <span className="badge badge-amber">{t("Seller takeover")}</span>
        )}
      </div>
      {handoffReason && (
        <p role="status" className="info-banner">
          {t(handoffReason)}
        </p>
      )}
      <p>
        {conversation.human_takeover
          ? t("Seller is handling replies. Automated order creation is paused.")
          : t("Automated conversation is active.")}
      </p>
      <label>
        {t("Reason for changing control")}
        <input
          value={reason}
          readOnly={locked}
          maxLength={4000}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <Button
        disabled={locked || !reason.trim() || !!session?.preview}
        onClick={() => void submit(false)}
      >
        {conversation.human_takeover
          ? t("Resume automation")
          : t("Take over conversation")}
      </Button>
      {conversation.human_takeover && (
        <>
          <label>
            {t("Seller reply")}
            <textarea
              dir="auto"
              value={text}
              readOnly={locked}
              maxLength={4000}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={locked}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            {t("Confirm this simulated reply. It stays in the app.")}
          </label>
          <Button
            disabled={locked || !text.trim() || !confirmed}
            onClick={() => void submit(true)}
          >
            {t("Record seller reply")}
          </Button>
        </>
      )}
      {pending && !busy && (
        <Button onClick={() => void submit(pending.kind === "reply")}>
          {t("Retry exact request")}
        </Button>
      )}
      {done && (
        <p role="status" className="success-banner">
          {done}
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  );
}
