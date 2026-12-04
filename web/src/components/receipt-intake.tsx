import { TranslatedText } from "./translated-text";
import { useEffect, useState, type ChangeEvent } from "react";
import { ImagePlus } from "lucide-react";
import type { EvidenceView, OrderView, RunAccepted } from "../lib/contracts";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { errorMessage } from "../lib/api";
import { Button } from "./ui/button";
import { JobStatus } from "./job-status";
import { ClaimIntake } from "./claim-intake";

export function ReceiptIntake({
  order,
  onAttached,
}: {
  order: OrderView;
  onAttached: (kind: "extraction" | "claim") => void;
}) {
  const { session, trackJob } = useSession();
  const online = useOnline();
  const [file, setFile] = useState<File>();
  const [evidence, setEvidence] = useState<EvidenceView>();
  const [url, setUrl] = useState("");
  const [job, setJob] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [manualRecorded, setManualRecorded] = useState(false);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0];
    setError("");
    setEvidence(undefined);
    setFile(undefined);
    setUrl("");
    setJob("");
    setManualRecorded(false);
    if (!next) return;
    if (
      next.size > 1048576 ||
      !["image/png", "image/jpeg", "image/webp"].includes(next.type)
    ) {
      setError("Choose a PNG, JPEG or WebP image no larger than 1 MiB.");
      return;
    }
    setFile(next);
  }
  async function attach(queue = false) {
    if (!session?.api || !file || busy || !online) return;
    setBusy(true);
    setError("");
    try {
      const uploaded =
        evidence ??
        (await session.api.request<EvidenceView>("/evidence", {
          method: "POST",
          binary: file,
        }));
      setEvidence(uploaded);
      if (!queue) return;
      const accepted = await session.api.request<RunAccepted>(
        `/orders/${encodeURIComponent(order.id)}/receipts`,
        {
          method: "POST",
          body: { expected_version: order.version, evidence_id: uploaded.id },
        },
      );
      trackJob(accepted.run_id);
      setJob(accepted.run_id);
      onAttached("extraction");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function view() {
    if (!evidence || !session?.api || busy) return;
    setBusy(true);
    setError("");
    try {
      const blob = await session.api.request<Blob>(
        `/evidence/${encodeURIComponent(evidence.id)}/content`,
        { response: "blob" },
      );
      setUrl(URL.createObjectURL(blob));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="surface detail-section">
      <h2>
        <TranslatedText text={"Receipt intake"} />
      </h2>
      <p className="muted">
        <TranslatedText
          text={
            "A receipt is a customer claim, not payment proof. Extraction creates a background task; merchant records still decide verification."
          }
        />
      </p>
      <label className="upload-label">
        <ImagePlus size={20} />
        <span>
          <TranslatedText text={"Choose receipt image"} />
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={choose}
            disabled={
              busy ||
              !!session?.preview ||
              !!evidence ||
              !!job ||
              manualRecorded
            }
          />
        </span>
      </label>
      {file && (
        <p className="muted">
          {file.name} · {Math.ceil(file.size / 1024)}{" "}
          <TranslatedText text={"KiB"} leading />
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {file && !evidence && (
        <Button disabled={busy || !online} onClick={() => attach(false)}>
          <TranslatedText text={"Upload private receipt"} />
        </Button>
      )}
      {evidence && !job && !manualRecorded && (
        <Button disabled={busy || !online} onClick={() => attach(true)}>
          <TranslatedText text={"Queue AI extraction"} />
        </Button>
      )}
      {evidence && (
        <Button variant="outline" onClick={view} disabled={busy}>
          <TranslatedText text={"View private normalized receipt"} />
        </Button>
      )}
      {url && (
        <img
          className="receipt-image"
          src={url}
          alt="Authorized normalized receipt"
        />
      )}
      {job && <JobStatus id={job} />}
      {evidence && !job && (
        <ClaimIntake
          order={order}
          evidenceId={evidence.id}
          key={evidence.id}
          onRecorded={() => {
            setManualRecorded(true);
            onAttached("claim");
          }}
        />
      )}
      {session?.preview && (
        <p className="muted">
          <TranslatedText
            text={"Receipt uploads are unavailable in the read-only preview."}
          />
        </p>
      )}
    </section>
  );
}
