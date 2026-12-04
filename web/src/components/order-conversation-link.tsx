import { useState, type FormEvent } from "react";
import type { ConversationPage, OrderView } from "../lib/contracts";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { useOnline } from "../lib/online";
import { errorMessage } from "../lib/api";
import { ResourceState } from "./common";
import { Button } from "./ui/button";

const empty: ConversationPage = { items: [], next_cursor: null };

export function OrderConversationLink({
  order,
  linked,
}: {
  order: OrderView;
  linked: () => void;
}) {
  const { session } = useSession();
  const { locale } = useLanguage();
  const online = useOnline();
  const ur = locale === "ur";
  const chats = useResource<ConversationPage>("/conversations?limit=50", empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || session.preview || busy || !online) return;
    const form = new FormData(event.currentTarget);
    if (form.get("confirmed") !== "on") {
      setError(ur ? "آپ کی تصدیق ضروری ہے۔" : "Your confirmation is required.");
      return;
    }
    const cid = String(form.get("conversation"));
    setBusy(true);
    setError("");
    try {
      await session.api.request(
        `/orders/${encodeURIComponent(order.id)}/link-conversation`,
        {
          method: "POST",
          body: {
            expected_version: order.version,
            conversation_id: cid,
            confirmed: true,
          },
        },
      );
      setSuccess(true);
      linked();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const matching = (chats.data?.items ?? []).filter(
    (chat) => chat.customer_id === order.customer_id,
  );
  return (
    <section className="detail-section">
      <h3>
        {ur ? "موجودہ گفتگو کا ثبوت سے تعلق" : "Link an existing conversation"}
      </h3>
      <p className="muted">
        {ur
          ? "صرف اسی خریدار کی حقیقی گفتگو کو منسلک کریں۔ اس سے ادائیگی یا منظوری نہیں بدلتی۔"
          : "Link only a real conversation with this customer. Payment and approval stay unchanged."}
      </p>
      <ResourceState
        loading={chats.loading}
        error={chats.error}
        retry={chats.refresh}
      >
        {success ? (
          <p role="status">
            {ur ? "گفتگو منسلک ہو گئی۔" : "Conversation linked."}
          </p>
        ) : matching.length ? (
          <form className="form-stack" onSubmit={submit}>
            <label>
              {ur ? "خریدار کی گفتگو" : "Customer conversation"}
              <select required name="conversation" disabled={busy}>
                {matching.map((chat) => (
                  <option key={chat.id} value={chat.id}>
                    {chat.id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                name="confirmed"
                required
                disabled={busy}
              />{" "}
              {ur
                ? "میں تصدیق کرتا ہوں کہ اس گفتگو کا آرڈر سے تعلق ہے۔"
                : "I confirm this conversation belongs with this order."}
            </label>
            <Button disabled={busy || !online || !!session?.preview}>
              {ur ? "گفتگو منسلک کریں" : "Link conversation"}
            </Button>
          </form>
        ) : (
          <p>
            {ur
              ? "اس صفحے پر اس خریدار کی کوئی گفتگو دستیاب نہیں۔"
              : "No conversation for this customer on the loaded page."}
          </p>
        )}
      </ResourceState>
      {chats.data?.next_cursor && (
        <p className="muted">
          {ur
            ? "مزید گفتگو دیکھنے کے لیے گفتگو کا صفحہ کھولیں۔"
            : "More conversations exist. Open Conversations to locate the relevant record."}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
