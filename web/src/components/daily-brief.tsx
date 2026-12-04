import { TranslatedText } from "./translated-text";
import { useState } from "react";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import type { CopilotAnswer } from "../lib/contracts";
import { errorMessage } from "../lib/api";
import { Button } from "./ui/button";
import { Speak } from "./speak";

export function DailyBrief() {
  const { session } = useSession();
  const { locale } = useLanguage();
  const [answer, setAnswer] = useState<CopilotAnswer>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    if (!session?.api || busy) return;
    setBusy(true);
    setError("");
    setAnswer(undefined);
    try {
      setAnswer(
        await session.api.request<CopilotAnswer>("/copilot/ask", {
          method: "POST",
          body: { question: "today summary", language: locale },
        }),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="surface detail-section">
      <h2>{locale === "ur" ? "آج کا خلاصہ" : "Today's spoken brief"}</h2>
      <Button
        variant="outline"
        disabled={busy || !!session?.preview}
        onClick={() => void load()}
      >
        {busy
          ? "Loading…"
          : locale === "ur"
            ? "آج کا خلاصہ لائیں"
            : "Load today's summary"}
      </Button>
      {answer && (
        <div>
          <p dir={locale === "ur" ? "rtl" : "ltr"}>{answer.answer}</p>
          <Speak text={answer.answer} />
          <details>
            <summary>
              <TranslatedText text={"Record references ("} />
              {answer.citations.length})
            </summary>
            {answer.citations.map((id) => (
              <p key={id}>{id}</p>
            ))}
          </details>
        </div>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  );
}
