import { TranslatedText } from "./translated-text";
import { useEffect, useState } from "react";
import type { AuditView } from "../lib/contracts";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { ApiError } from "../lib/api";
import { activityExplanation } from "../../../shared/activityLabels";

export function LiveActivity() {
  const { session } = useSession();
  const { t, locale } = useLanguage();
  const [enabled, setEnabled] = useState(true);
  const [visible, setVisible] = useState(document.visibilityState !== "hidden");
  const [events, setEvents] = useState<AuditView[]>([]);
  const [status, setStatus] = useState("Connecting…");
  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useEffect(() => {
    const api = session?.api;
    if (!api || !enabled || !visible) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let after = 0;
    let delay = 1000;
    async function connect() {
      try {
        if (controller.signal.aborted || !api) return;
        setStatus("Connecting…");
        await api.watchActivity(
          after,
          controller.signal,
          (event) => {
            if (event.sequence && event.sequence > after) {
              after = event.sequence;
              setStatus("Live");
              delay = 1000;
              setEvents((current) =>
                [
                  event,
                  ...current.filter((item) => item.id !== event.id),
                ].slice(0, 100),
              );
            }
          },
          () => setStatus("Connected · awaiting activity"),
        );
      } catch (cause) {
        if (controller.signal.aborted) return;
        setStatus("Disconnected · history remains available");
        if (cause instanceof ApiError && [401, 403, 404].includes(cause.status))
          return;
        delay = Math.min(30_000, delay * 2);
      }
      if (!controller.signal.aborted)
        timer = setTimeout(() => void connect(), delay);
    }
    void connect();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [session?.api, enabled, visible]);

  if (session?.preview)
    return (
      <p className="info-banner">
        <TranslatedText
          text={
            "Synthetic preview — live activity requires a connected account."
          }
        />
      </p>
    );

  return (
    <section
      className="surface detail-section"
      aria-label={t("Live agent activity")}
    >
      <div className="section-heading">
        <h2>{t("Live activity")}</h2>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />{" "}
          {t("Live updates")}
        </label>
      </div>
      <p role="status">{t(!enabled || !visible ? "Paused" : status)}</p>
      <p className="muted">
        <TranslatedText
          text={
            "Recorded actions and worker steps, not private model reasoning. Most recent 100 received events."
          }
        />
      </p>
      {events.length === 0 ? (
        <p className="muted">
          {t("No live events received in this session yet.")}
        </p>
      ) : (
        <ol>
          {events.slice(0, 20).map((event) => (
            <li key={event.id}>
              <strong>{event.action.replaceAll(".", " · ")}</strong> —{" "}
              <bdi>{event.target_id.slice(0, 12)}</bdi>{" "}
              <p className="muted">{activityExplanation(event.action, locale)}</p>
              <time dateTime={event.created_at}>
                {new Date(event.created_at).toLocaleTimeString()}
              </time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
