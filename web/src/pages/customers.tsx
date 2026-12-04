import { useLanguage } from "../lib/i18n";
import { TranslatedText } from "../components/translated-text";
import { useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Plus, X } from "lucide-react";
import type { CustomerView } from "../lib/contracts";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { errorMessage } from "../lib/api";
import {
  Avatar,
  Empty,
  PageHeader,
  Pagination,
  ResourceState,
} from "../components/common";
import { Button } from "../components/ui/button";

const emptyCustomers: CustomerView[] = [];
export function Customers() {
  const { t } = useLanguage();

  const { session } = useSession();
  const online = useOnline();
  const [cursor, setCursor] = useState<string | null>(null);
  const result = useResource<CustomerView[]>(
    `/customers?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    emptyCustomers,
  );
  const [editing, setEditing] = useState<CustomerView | "new" | null>(null);
  const [newId, setNewId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const profile = editing && editing !== "new" ? editing : null;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || busy || !online) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await session.api.request(
        `/customers/${encodeURIComponent(profile?.id ?? newId)}`,
        {
          method: "PUT",
          body: {
            expected_version: profile?.version ?? 0,
            name: String(form.get("name")).trim(),
            phone: String(form.get("phone")).trim(),
            address: String(form.get("address")).trim(),
            preferences: String(form.get("preferences")).trim(),
            language: String(form.get("language")),
          },
        },
      );
      setEditing(null);
      result.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <PageHeader
        title={t("Customers")}
        subtitle="Keep the details that make service personal."
      >
        <Button
          disabled={!!session?.preview || !online}
          onClick={() => {
            setNewId(crypto.randomUUID());
            setEditing("new");
            setError("");
          }}
        >
          <Plus size={16} />
          <TranslatedText text={"Add customer"} />
        </Button>
      </PageHeader>
      <section className="surface detail-section">
        <ResourceState
          loading={result.loading}
          error={result.error}
          retry={result.refresh}
        >
          {result.data?.length ? (
            result.data.map((customer) => (
              <div className="audit-row" key={customer.id}>
                <Avatar name={customer.name} />
                <div>
                  <strong>{customer.name}</strong>
                  <p className="muted">{customer.id}</p>
                  <p>{customer.phone}</p>
                </div>
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditing(customer);
                    setError("");
                  }}
                >
                  <TranslatedText text={"Edit profile"} />
                </Button>
              </div>
            ))
          ) : (
            <Empty />
          )}
        </ResourceState>
        <Pagination
          cursor={cursor}
          next={result.data?.length === 20 ? result.data.at(-1)?.id : null}
          onChange={setCursor}
        />
      </section>
      <Dialog.Root
        open={!!editing}
        onOpenChange={(open) => {
          if (!open && !busy) setEditing(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog-content" key={profile?.id ?? newId}>
            <Dialog.Title>
              {profile ? "Edit customer" : "Add customer"}
            </Dialog.Title>
            <Dialog.Description>
              <TranslatedText
                text={
                  "Contact details are private. Do not enter account numbers or identity documents."
                }
              />
            </Dialog.Description>
            <form className="form-stack" onSubmit={save}>
              <label>
                <TranslatedText text={"Name"} />
                <input
                  name="name"
                  required
                  maxLength={120}
                  defaultValue={profile?.name}
                />
              </label>
              <label>
                <TranslatedText text={"Phone"} />
                <input
                  name="phone"
                  type="tel"
                  maxLength={40}
                  defaultValue={profile?.phone}
                />
              </label>
              <label>
                <TranslatedText text={"Address"} />
                <textarea
                  name="address"
                  maxLength={500}
                  defaultValue={profile?.address}
                />
              </label>
              <label>
                <TranslatedText text={"Preferences"} />
                <textarea
                  name="preferences"
                  maxLength={1000}
                  defaultValue={profile?.preferences}
                />
              </label>
              <label>
                <TranslatedText text={"Language"} />
                <select
                  name="language"
                  defaultValue={profile?.language ?? "en"}
                >
                  <option value="en">
                    <TranslatedText text={"English"} />
                  </option>
                  <option value="ur">
                    <TranslatedText text={"Urdu"} />
                  </option>
                  <option value="roman_ur">
                    <TranslatedText text={"Roman Urdu"} />
                  </option>
                </select>
              </label>
              {error && (
                <p role="alert" className="form-error">
                  {error}
                </p>
              )}
              <Button disabled={busy || !online}>
                {busy ? "Saving…" : "Save customer"}
              </Button>
            </form>
            <Dialog.Close
              disabled={busy}
              className="dialog-close"
              aria-label={t("Close")}
            >
              <X size={18} />
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
