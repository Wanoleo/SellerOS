import { TranslatedText } from "../components/translated-text";
import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, Sparkles } from "lucide-react";
import type { AuditPage, CopilotAnswer } from "../lib/contracts";
import { VoiceIntake } from "../components/voice-intake";
import { previewAudit } from "../lib/fixtures";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { errorMessage } from "../lib/api";
import {
  Empty,
  PageHeader,
  Pagination,
  ResourceState,
} from "../components/common";
import { Button } from "../components/ui/button";
import { LiveActivity } from "../components/live-activity";
import { Speak } from "../components/speak";
import { AIAdvisory } from "../components/ai-advisory";

export function Activity() {
  const [cursor, setCursor] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [actionDraft, setActionDraft] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [actorDraft, setActorDraft] = useState("");
  const [targetDraft, setTargetDraft] = useState("");
  const [scopeFilter, setScopeFilter] = useState({ actor: "", target: "" });
  const result = useResource<AuditPage>(
    `/audit?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}${actionFilter ? `&action=${encodeURIComponent(actionFilter)}` : ""}${scopeFilter.actor ? `&actor_id=${encodeURIComponent(scopeFilter.actor)}` : ""}${scopeFilter.target ? `&target_id=${encodeURIComponent(scopeFilter.target)}` : ""}`,
    previewAudit,
  );
  const { t } = useLanguage();
  const visible = (result.data?.items ?? []).filter((entry) =>
    `${entry.action} ${entry.actor_id} ${entry.target_id}`
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  return (
    <div className="page">
      <PageHeader
        title={t("Activity")}
        subtitle="A factual record of what happened."
      >
        <Button variant="outline" onClick={result.refresh}>
          {t("Refresh")}
        </Button>
      </PageHeader>
      <LiveActivity />
      <form
        className="surface detail-section"
        onSubmit={(event) => {
          event.preventDefault();
          setCursor(null);
          setActionFilter(actionDraft.trim());
          setScopeFilter({
            actor: actorDraft.trim(),
            target: targetDraft.trim(),
          });
        }}
      >
        <label>
          {t("Search all audit history by exact action")}
          <input
            value={actionDraft}
            maxLength={128}
            onChange={(event) => setActionDraft(event.target.value)}
            placeholder={t("dispatch.approved")}
          />
        </label>
        <label>
          {t("Actor ID (optional)")}
          <input
            value={actorDraft}
            maxLength={128}
            onChange={(event) => setActorDraft(event.target.value)}
          />
        </label>
        <label>
          {t("Target ID (optional)")}
          <input
            value={targetDraft}
            maxLength={128}
            onChange={(event) => setTargetDraft(event.target.value)}
          />
        </label>
        <Button>{t("Apply history filter")}</Button>
      </form>
      <section className="surface detail-section">
        <label>
          {t("Filter this loaded history page by action, actor or target")}
          <input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </label>
        <ResourceState
          loading={result.loading}
          error={result.error}
          retry={result.refresh}
        >
          {visible.length ? (
            visible.map((entry) => (
              <div className="audit-row" key={entry.id}>
                <span className="focus-icon mint">
                  <ShieldCheck size={19} />
                </span>
                <div>
                  <strong>{entry.action}</strong>
                  <p className="muted">
                    <bdi>{entry.target_id}</bdi> · <bdi>{entry.actor_id}</bdi>
                  </p>
                  {entry.request_id && (
                    <small>
                      {t("Request")} <bdi>{entry.request_id}</bdi>
                    </small>
                  )}
                  <details>
                    <summary>{t("Audit details")}</summary>
                    <p className="muted">
                      {t(
                        "Inputs are redacted. Fingerprints bind the request and recorded output; message bodies and private details are never shown here.",
                      )}
                    </p>
                    <dl>
                      <dt>{t("Input fingerprint")}</dt>
                      <dd>
                        <bdi>
                          {entry.input_hash ??
                            t("Unavailable for older events")}
                        </bdi>
                      </dd>
                      <dt>{t("Recorded output")}</dt>
                      <dd>
                        <bdi>{entry.action}</bdi>
                      </dd>
                      {entry.input_summary && (
                        <>
                          <dt>{t("Request context")}</dt>
                          <dd>
                            {t(
                              entry.input_summary.actor_role === "owner"
                                ? "Owner"
                                : "Staff",
                            )}{" "}
                            ·{" "}
                            {t(
                              entry.input_summary.execution === "agent"
                                ? "Agent"
                                : "Human",
                            )}
                          </dd>
                        </>
                      )}
                      {entry.output_summary && (
                        <>
                          <dt>{t("Result record")}</dt>
                          <dd>
                            <bdi>{entry.output_summary.record_kind}</bdi> ·{" "}
                            {t("Version")}{" "}
                            {entry.output_summary.record_version ?? "—"}
                          </dd>
                          {entry.output_summary.order_status && (
                            <>
                              <dt>{t("Order status")}</dt>
                              <dd>
                                <bdi>{entry.output_summary.order_status}</bdi>
                              </dd>
                            </>
                          )}
                          {entry.output_summary.payment_status && (
                            <>
                              <dt>{t("Payment status")}</dt>
                              <dd>
                                <bdi>{entry.output_summary.payment_status}</bdi>
                              </dd>
                            </>
                          )}
                          {entry.output_summary.job_status && (
                            <>
                              <dt>{t("Task status")}</dt>
                              <dd>
                                <bdi>{entry.output_summary.job_status}</bdi>
                              </dd>
                            </>
                          )}
                        </>
                      )}
                      <dt>{t("Actor")}</dt>
                      <dd>
                        <bdi>{entry.actor_id}</bdi>
                      </dd>
                      <dt>{t("Run")}</dt>
                      <dd>
                        <bdi>{entry.run_id ?? "—"}</bdi>
                      </dd>
                      <dt>{t("Before state fingerprint")}</dt>
                      <dd>
                        <bdi>{entry.before_hash ?? "—"}</bdi>
                      </dd>
                      <dt>{t("After state fingerprint")}</dt>
                      <dd>
                        <bdi>{entry.after_hash ?? "—"}</bdi>
                      </dd>
                      <dt>{t("Correlation")}</dt>
                      <dd>
                        <bdi>{entry.correlation_id ?? "—"}</bdi>
                      </dd>
                    </dl>
                  </details>
                </div>
                <time dateTime={entry.created_at}>
                  {new Date(entry.created_at).toLocaleString("en-PK", {
                    timeZone: "Asia/Karachi",
                  })}
                </time>
              </div>
            ))
          ) : (
            <Empty />
          )}
        </ResourceState>
        <Pagination
          next={result.data?.next_cursor}
          cursor={cursor}
          onChange={setCursor}
        />
      </section>
    </div>
  );
}

export function Copilot() {
  const { session } = useSession();
  const { t, locale } = useLanguage();
  const [answer, setAnswer] = useState<CopilotAnswer>();
  const [question, setQuestion] = useState("");
  const [replyLanguage, setReplyLanguage] = useState<"en" | "ur" | "roman_ur">(
    locale,
  );
  const [transcriptConfidence, setTranscriptConfidence] = useState<
    number | null
  >(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || busy) return;
    setBusy(true);
    setError("");
    setAnswer(undefined);
    try {
      const form = new FormData(event.currentTarget);
      setAnswer(
        await session.api.request<CopilotAnswer>("/copilot/ask", {
          method: "POST",
          body: {
            question: String(form.get("question")),
            language: replyLanguage,
          },
        }),
      );
      setTranscriptConfidence(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page narrow-page">
      <PageHeader
        title={t("Ask SellerOS")}
        subtitle="Read-only business assistant"
      />
      <section className="surface detail-section copilot-panel">
        <details>
          <summary>{t("Ask using a voice note")}</summary>
          <VoiceIntake
            conversation=""
            onAccepted={() => undefined}
            questionReady={(loadedText, confidenceBps) => {
              setQuestion(loadedText);
              setTranscriptConfidence(confidenceBps ?? null);
              textareaRef.current?.focus();
            }}
          />
        </details>
        <span className="focus-icon lavender">
          <Sparkles size={23} />
        </span>
        <h2>
          <TranslatedText text={"A little context for your numbers."} />
        </h2>
        <p className="muted">
          <TranslatedText
            text={
              "Read-only deterministic business queries with record citations. Code computes every financial figure and stock count; Copilot never changes orders or verifies payments."
            }
          />
        </p>
        {transcriptConfidence !== null && (
          <p
            role="status"
            className={
              transcriptConfidence < 9000 ? "form-error" : "info-banner"
            }
          >
            {transcriptConfidence < 9000
              ? t("Low confidence: correct the question before asking.")
              : t(
                  "Transcript loaded. Review or edit the text below before asking.",
                )}{" "}
            (<bdi>{(transcriptConfidence / 100).toFixed(1)}%</bdi>)
          </p>
        )}
        <form onSubmit={ask} className="form-stack">
          <label>
            {t("Language")}
            <select
              aria-label={t("Reply language")}
              value={replyLanguage}
              onChange={(event) =>
                setReplyLanguage(event.target.value as typeof replyLanguage)
              }
            >
              <option value="en">
                <TranslatedText text={"English"} />
              </option>
              <option value="ur">اردو</option>
              <option value="roman_ur">
                <TranslatedText text={"Roman Urdu"} />
              </option>
            </select>
          </label>
          <label>
            {t("Ask a question")}
            <textarea
              ref={textareaRef}
              dir="auto"
              name="question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              required
              maxLength={4000}
              rows={3}
              placeholder={t("How much revenue has been fulfilled?")}
            />
          </label>
          <Button disabled={busy || !question.trim() || !!session?.preview}>
            {t(busy ? "Submitting…" : "Ask SellerOS")}
          </Button>
        </form>
        {!busy && (
          <AIAdvisory
            key={`${question}:${replyLanguage}`}
            task="copilot"
            text={question}
            language={replyLanguage}
            onResult={(value) => {
              if ("answer" in value) {
                setAnswer(value);
                setTranscriptConfidence(null);
              }
            }}
          />
        )}
        {session?.preview && (
          <p className="muted">
            {t("Read-only preview")}{" "}
            <TranslatedText
              text={"· connect the backend to ask a question."}
              leading
            />
          </p>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {answer && (
          <div className="copilot-answer" role="status">
            <h3>{t("From your records")}</h3>
            <p dir="auto">{answer.answer}</p>
            <Speak text={answer.answer} />
            <details>
              <summary>
                <TranslatedText text={"Sources ("} />
                {answer.citations.length})
              </summary>
              {answer.citations.map((source, i) => (
                <p key={i}>
                  <bdi>{source}</bdi>
                </p>
              ))}
            </details>
          </div>
        )}
      </section>
    </div>
  );
}

export function Help() {
  const { t } = useLanguage();

  return (
    <div className="page narrow-page">
      <PageHeader
        title={t("Help & setup")}
        subtitle="A clear start for your workspace."
      />
      <section className="surface detail-section">
        <h2>
          <TranslatedText text={"Local connected mode"} />
        </h2>
        <p>
          <TranslatedText
            text={
              "Follow api/TEAM_QUICKSTART.md to start the backend emulators and seed synthetic accounts, then launch this app using web/README.md."
            }
          />
        </p>
        <h2>
          <TranslatedText text={"What is connected?"} />
        </h2>
        <p>
          <TranslatedText
            text={
              "Order creation and guarded fulfillment, metrics, chronological conversation history, seller takeover/resume, simulated incoming messages/photos/voice, private receipt upload and advisory confidence review, owner claim attestation, merchant CSV and SMS preview/staging with explicit confirmation, background tasks, encrypted customer contact review, catalog photos/variants, packing slips, evidence explorer, live audit feed and the read-only copilot."
            }
          />
        </p>
        <h2>
          <TranslatedText text={"Simulation boundaries"} />
        </h2>
        <p>
          <TranslatedText
            text={
              "Customer messaging, clarification draft sends and courier booking/delivery are simulated and stay inside SellerOS (see docs/SIMULATIONS.md). No WhatsApp, Instagram, bank or courier API is contacted."
            }
          />
        </p>
        <Link className="text-link" to="/">
          <TranslatedText text={"Back to workspace"} />
        </Link>
      </section>
    </div>
  );
}
