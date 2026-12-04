import { TranslatedText } from "./translated-text";
import { useState } from "react";
import { useSession } from "../lib/session";
import { errorMessage } from "../lib/api";
import type { RunAccepted } from "../lib/contracts";
import { PhotoUpload } from "./photo-upload";
import { Button } from "./ui/button";
import { JobStatus } from "./job-status";

export function ProductPhotoIntake({
  conversation,
  refresh,
}: {
  conversation: string;
  refresh: () => void;
}) {
  const { session, trackJob } = useSession();
  const [photo, setPhoto] = useState<{ id: string; client: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [job, setJob] = useState("");
  async function send() {
    if (!photo || !session?.api || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await session.api.request<RunAccepted>(
        `/conversations/${encodeURIComponent(conversation)}/messages`,
        {
          method: "POST",
          body: {
            type: "product_photo",
            evidence_id: photo.id,
            client_message_id: photo.client,
          },
        },
      );
      trackJob(result.run_id);
      setJob(result.run_id);
      setPhoto(undefined);
      refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="message-intake form-stack">
      <summary>
        <TranslatedText text={"Identify a product from a customer photo"} />
      </summary>
      <p className="muted">
        <TranslatedText
          text={
            "Simulated customer input. A photo suggests a catalog match; quantity, payment mode and a fresh confirmation are still required."
          }
        />
      </p>
      <PhotoUpload
        disabled={busy || !!photo}
        uploaded={(id) => setPhoto({ id, client: crypto.randomUUID() })}
      />
      {photo && (
        <Button disabled={busy} onClick={() => void send()}>
          <TranslatedText text={"Send product photo for identification"} />
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
      {job && <JobStatus id={job} />}
    </details>
  );
}
