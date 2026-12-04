import { TranslatedText } from "../components/translated-text";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { ClarificationDraft } from "../lib/contracts";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { useLanguage } from "../lib/i18n";
import { errorMessage } from "../lib/api";
import { Empty, PageHeader, ResourceState } from "../components/common";
import { Button } from "../components/ui/button";

export function Drafts() {
  const { session } = useSession();
  const online = useOnline();
  const { t } = useLanguage();
  const drafts = useResource<ClarificationDraft[]>("/drafts?limit=100", []);
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function approve(draft: ClarificationDraft) {
    if (!session?.api || !confirmed[draft.id] || busy || !online) return;
    setBusy(draft.id);
    setError("");
    setDone("");
    try {
      await session.api.request(
        `/drafts/${encodeURIComponent(draft.id)}/approve`,
        {
          method: "POST",
          body: { expected_version: draft.version ?? 1 },
        },
      );
      setConfirmed((value) => ({ ...value, [draft.id]: false }));
      setDone(
        "Draft approved for simulated delivery. No external message was sent.",
      );
      drafts.refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="page">
      <PageHeader
        title={t("Customer follow-ups")}
        subtitle="Review each message before approving a simulated send."
      >
        <Button variant="outline" onClick={drafts.refresh}>
          {t("Refresh")}
        </Button>
      </PageHeader>
      <p className="info-banner">
        <TranslatedText
          text={
            "This channel is simulated. No WhatsApp or Instagram message is sent. The server may disable simulated sending in this environment."
          }
        />
      </p>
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
      <ResourceState
        loading={drafts.loading}
        error={drafts.error}
        retry={drafts.refresh}
      >
        {!drafts.data?.length ? (
          <Empty text="No customer follow-ups awaiting approval" />
        ) : (
          drafts.data.map((draft) => (
            <section className="surface detail-section" key={draft.id}>
              <Link to={`/orders/${encodeURIComponent(draft.order_id)}`}>
                {t("Order")}{" "}
                <bdi>#{draft.order_id.slice(0, 8).toUpperCase()}</bdi>
              </Link>
              <p className="muted">
                {draft.status === "sent"
                  ? t("Sent (simulated)")
                  : t("Awaiting your approval")}{" "}
                · {draft.language}
              </p>
              <blockquote dir={draft.language === "ur" ? "rtl" : "auto"}>
                {draft.text}
              </blockquote>
              <time dateTime={draft.ts}>
                {new Date(draft.ts).toLocaleString()}
              </time>
              {draft.status !== "sent" && (
                <div className="form-stack">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={!!confirmed[draft.id]}
                      onChange={(event) =>
                        setConfirmed((value) => ({
                          ...value,
                          [draft.id]: event.target.checked,
                        }))
                      }
                      disabled={!!busy}
                    />
                    <TranslatedText
                      text={
                        "I reviewed this exact message and approve its simulated send."
                      }
                    />
                  </label>
                  <Button
                    disabled={
                      !confirmed[draft.id] ||
                      !!busy ||
                      !online ||
                      !!session?.preview
                    }
                    onClick={() => void approve(draft)}
                  >
                    {t(
                      busy === draft.id
                        ? "Submitting…"
                        : "Approve simulated send",
                    )}
                  </Button>
                </div>
              )}
            </section>
          ))
        )}
      </ResourceState>
    </div>
  );
}
