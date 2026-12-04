import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type {
  CustomerRequest,
  CustomerView,
  OrderView,
} from "../lib/contracts";
import { useSession } from "../lib/session";
import { useResource } from "../lib/resource";
import { useLanguage } from "../lib/i18n";
import { errorMessage, isAmbiguous } from "../lib/api";
import { Button } from "./ui/button";
import { ResourceState, statusText } from "./common";

export function ConversationCheckout({ customer }: { customer: string }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const profile = useResource<CustomerView | null>(
    open ? `/customers/${encodeURIComponent(customer)}` : null,
    null,
  );
  const orders = useResource<OrderView[]>(
    open ? `/customers/${encodeURIComponent(customer)}/orders` : null,
    [],
  );
  return (
    <section className="message-intake form-stack">
      <Button
        variant="outline"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        {t("Contact, delivery details and previous orders")}
      </Button>
      {open && (
        <>
          <p className="muted">
            {t(
              "Review customer-provided contact details here. The server encrypts the profile. These fields are kept out of sales-model prompts. Saving does not verify a payment or approve dispatch.",
            )}
          </p>
          <ResourceState
            loading={profile.loading}
            error={profile.error}
            retry={profile.refresh}
          >
            {profile.data && (
              <CheckoutForm
                key={`${customer}-${profile.data.version}`}
                customer={profile.data}
                refresh={profile.refresh}
              />
            )}
          </ResourceState>
          <ResourceState
            loading={orders.loading}
            error={orders.error}
            retry={orders.refresh}
          >
            {orders.data?.length ? (
              orders.data.map((order) => (
                <Link
                  className="text-link"
                  key={order.id}
                  to={`/orders/${encodeURIComponent(order.id)}`}
                >
                  {t("Order")} <bdi>#{order.id.slice(0, 8)}</bdi> ·{" "}
                  {t(statusText(order.status))} ·{" "}
                  {t(statusText(order.payment_status))}
                </Link>
              ))
            ) : (
              <p className="muted">
                {t("No previous orders for this customer yet.")}
              </p>
            )}
          </ResourceState>
        </>
      )}
    </section>
  );
}

function CheckoutForm({
  customer,
  refresh,
}: {
  customer: CustomerView;
  refresh: () => void;
}) {
  const { session } = useSession();
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<CustomerRequest | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || busy) return;
    const form = new FormData(event.currentTarget);
    const body: CustomerRequest = pending ?? {
      expected_version: customer.version,
      name: String(form.get("name")).trim(),
      phone: String(form.get("phone")).trim(),
      address: String(form.get("address")).trim(),
      preferences: String(form.get("preferences")).trim(),
      language: customer.language as CustomerRequest["language"],
    };
    setPending(body);
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await session.api.request(
        `/customers/${encodeURIComponent(customer.id)}`,
        { method: "PUT", body },
      );
      setPending(null);
      setSaved(true);
      refresh();
    } catch (cause) {
      setError(errorMessage(cause));
      if (!isAmbiguous(cause)) setPending(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form-stack" onSubmit={save}>
      <fieldset disabled={busy || !!pending} className="form-fields">
        <label>
          {t("Name")}
          <input
            name="name"
            required
            maxLength={120}
            defaultValue={customer.name}
            autoComplete="off"
          />
        </label>
        <label>
          {t("Phone")}
          <input
            name="phone"
            required
            maxLength={40}
            defaultValue={customer.phone}
            autoComplete="off"
            inputMode="tel"
          />
        </label>
        <label>
          {t("Delivery address")}
          <textarea
            name="address"
            required
            maxLength={500}
            defaultValue={customer.address}
            autoComplete="off"
          />
        </label>
        <label>
          {t("Preferences")}
          <textarea
            name="preferences"
            maxLength={1000}
            defaultValue={customer.preferences}
          />
        </label>
        <label className="checkbox-label">
          <input type="checkbox" required />
          {t("I reviewed these details with the customer.")}
        </label>
      </fieldset>
      {saved && (
        <p role="status" className="success-banner">
          {t("Contact details saved.")}
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <Button disabled={busy || !!session?.preview}>
        {t(
          pending
            ? "Retry exact profile update"
            : "Save reviewed contact details",
        )}
      </Button>
    </form>
  );
}
