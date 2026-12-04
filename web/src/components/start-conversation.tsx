import { TranslatedText } from "./translated-text";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { ConversationView, CustomerView } from "../lib/contracts";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { errorMessage, isAmbiguous } from "../lib/api";
import { Button } from "./ui/button";
import { ResourceState } from "./common";

const noCustomers: CustomerView[] = [];
export function StartConversation({ onCreated }: { onCreated: () => void }) {
  const { session } = useSession();
  const online = useOnline();
  const navigate = useNavigate();
  const customers = useResource<CustomerView[]>(
    "/customers?limit=100",
    noCustomers,
  );
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || session.preview || !online || busy) return;
    const customer =
      pending ?? String(new FormData(event.currentTarget).get("customer"));
    setBusy(true);
    setError("");
    setPending(customer);
    try {
      const conversation = await session.api.request<ConversationView>(
        "/conversations",
        { method: "POST", body: { customer_id: customer } },
      );
      setPending(null);
      onCreated();
      navigate(`/conversations/${encodeURIComponent(conversation.id)}`);
    } catch (e) {
      setError(errorMessage(e));
      if (!isAmbiguous(e)) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="surface detail-section">
      <summary>
        <TranslatedText text={"Start a simulated customer conversation"} />
      </summary>
      <p className="muted">
        <TranslatedText
          text={
            "Use synthetic customers only. Messages and agent replies stay in SellerOS; nothing is sent to WhatsApp."
          }
        />
      </p>
      <ResourceState
        loading={customers.loading}
        error={customers.error}
        retry={customers.refresh}
      >
        <form className="form-stack" onSubmit={submit}>
          <label>
            <TranslatedText text={"Simulated customer"} />
            <select
              name="customer"
              required
              disabled={busy || !!pending || !!session?.preview}
            >
              <option value="">
                <TranslatedText text={"Choose a customer"} />
              </option>
              {customers.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.id}
                </option>
              ))}
            </select>
          </label>
          <Button
            disabled={
              busy || !online || !!session?.preview || !customers.data?.length
            }
          >
            {busy
              ? "Starting..."
              : pending
                ? "Retry exact conversation"
                : "Start simulated conversation"}
          </Button>
        </form>
      </ResourceState>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </details>
  );
}
