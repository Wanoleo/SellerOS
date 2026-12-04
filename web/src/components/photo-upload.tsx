import { TranslatedText } from "./translated-text";
import { useState } from "react";
import { useSession } from "../lib/session";
import type { EvidenceView } from "../lib/contracts";
import { errorMessage } from "../lib/api";
import { Button } from "./ui/button";

export function PhotoUpload({
  uploaded,
  disabled = false,
}: {
  uploaded: (id: string) => void;
  disabled?: boolean;
}) {
  const { session } = useSession();
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function upload() {
    if (!file || busy || !session?.api) return;
    setBusy(true);
    setError("");
    try {
      const image = await session.api.request<EvidenceView>("/evidence", {
        method: "POST",
        binary: file,
      });
      uploaded(image.id);
      setFile(undefined);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="form-stack">
      <label>
        <TranslatedText
          text={"Private product photo (PNG, JPEG, WebP; at most 1 MiB)"}
        />
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={disabled || busy || !!session?.preview}
          onChange={(event) => {
            const next = event.target.files?.[0];
            setError("");
            setFile(undefined);
            if (
              next &&
              (next.size > 1048576 ||
                !["image/png", "image/jpeg", "image/webp"].includes(next.type))
            ) {
              setError("Choose a supported image no larger than 1 MiB.");
              return;
            }
            setFile(next);
          }}
        />
      </label>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || busy || !file || !!session?.preview}
        onClick={() => void upload()}
      >
        {busy ? "Uploading." : "Upload selected photo"}
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
