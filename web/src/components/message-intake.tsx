import { TranslatedText } from "./translated-text";
import { useState, type FormEvent } from "react";
import type { RunAccepted, TextMessageRequest } from "../lib/contracts";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { errorMessage, isAmbiguous } from "../lib/api";
import { Button } from "./ui/button";
import { JobStatus } from "./job-status";
import { VoiceIntake } from "./voice-intake";

export function MessageIntake({
  conversation,
  onAccepted,
}: {
  conversation: string;
  onAccepted: () => void;
}) {
  const { session, trackJob } = useSession();
  const online = useOnline();
  const [text, setText] = useState("");
  const [pending, setPending] = useState<TextMessageRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [job, setJob] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || busy || !online || !text.trim()) return;
    const payload: TextMessageRequest = pending ?? {
      type: "text",
      text: text.trim(),
      client_message_id: crypto.randomUUID(),
    };
    setPending(payload);
    setBusy(true);
    setError("");
    try {
      const accepted = await session.api.request<RunAccepted>(
        `/conversations/${encodeURIComponent(conversation)}/messages`,
        { method: "POST", body: payload },
      );
      trackJob(accepted.run_id);
      setJob(accepted.run_id);
      setText("");
      setPending(null);
      onAccepted();
    } catch (e) {
      setError(errorMessage(e));
      if (!isAmbiguous(e)) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="message-intake">
      <h3>
        <TranslatedText text={"Simulate an incoming customer message"} />
      </h3>
      <p className="muted">
        <TranslatedText
          text={
            "This writes a synthetic customer message to the simulated channel. It does not send a reply or contact WhatsApp."
          }
        />
      </p>
      <form className="form-stack" onSubmit={submit}>
        <label>
          <TranslatedText text={"Customer message"} />
          <textarea
            dir="auto"
            required
            maxLength={4000}
            rows={3}
            value={text}
            readOnly={busy || !!pending}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <Button disabled={busy || !online || !!session?.preview}>
          {busy
            ? "Submitting…"
            : pending
              ? "Retry exact message"
              : "Simulate incoming message"}
        </Button>
      </form>
      {job && <JobStatus id={job} />}
      <VoiceIntake
        key={conversation}
        conversation={conversation}
        onAccepted={onAccepted}
      />
    </section>
  );
}
