import { TranslatedText } from "./translated-text";
import { useState } from "react";
import type { CustomerView, OrderView } from "../lib/contracts";
import { useSession } from "../lib/session";
import { useDirectory } from "../lib/directory";
import { useLanguage } from "../lib/i18n";
import { previewProducts } from "../lib/fixtures";
import { errorMessage } from "../lib/api";
import { money } from "../lib/money";
import { statusText } from "./common";
import { Button } from "./ui/button";
import "./packing-slip.css";

export function PackingSlip({ order }: { order: OrderView }) {
  const { session } = useSession();
  const directory = useDirectory();
  const { t } = useLanguage();
  const [customer, setCustomer] = useState<CustomerView>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    if (!session?.api || busy) return;
    setBusy(true);
    setError("");
    setConfirmed(false);
    try {
      setCustomer(
        await session.api.request<CustomerView>(
          `/customers/${encodeURIComponent(order.customer_id)}`,
        ),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const productLabel = (productId: string) =>
    (session?.preview
      ? previewProducts.items.find((p) => p.id === productId)?.name
      : directory.products[productId]) ?? `Product ${productId.slice(0, 8)}`;

  const missingContact =
    customer && (!customer.address.trim() || !customer.phone.trim());

  return (
    <section className="surface detail-section">
      <h2>{t("Packing preparation")}</h2>
      <p className="muted">
        {t(
          "Review current contact details before printing. This is not a courier label or payment receipt.",
        )}
      </p>
      <Button
        variant="outline"
        disabled={busy || !!session?.preview}
        onClick={() => void load()}
      >
        {t(busy ? "Loading…" : "Prepare packing slip")}
      </Button>
      {customer && (
        <>
          <article className="packing-slip">
            <h2>
              <TranslatedText text={"SellerOS · Packing slip"} />
            </h2>
            <p>
              {t("Order")} <bdi>#{order.id}</bdi> · {t("Version")}{" "}
              {order.version}
            </p>
            <p>
              {t("Status")}: {t(statusText(order.status))} · {t("Payment")}:{" "}
              {t(statusText(order.payment_status))}
            </p>
            <p>
              {customer.name}
              <br />
              <bdi>{customer.phone || "Phone missing"}</bdi>
              <br />
              {customer.address || "Delivery address missing"}
            </p>
            <ul>
              {order.items.map((item) => (
                <li key={item.product_id}>
                  {item.quantity} × {productLabel(item.product_id)} ·{" "}
                  <bdi>{money(item.unit_price_paisa)}</bdi>
                </li>
              ))}
            </ul>
            <strong>
              {t("Total")} <bdi>{money(order.total_paisa)}</bdi>
            </strong>
            <p>
              <TranslatedText
                text={
                  "NOT A PAYMENT RECEIPT. Does not book a courier or authorize dispatch."
                }
              />
            </p>
          </article>
          {missingContact && (
            <p role="status" className="form-error">
              {t("Add customer phone and delivery address before printing.")}
            </p>
          )}
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={!!missingContact}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            {t("I checked the recipient, phone and delivery address.")}
          </label>
          <Button
            disabled={!confirmed || !!missingContact}
            onClick={() => window.print()}
          >
            {t("Print reviewed packing slip")}
          </Button>
        </>
      )}
      {error && (
        <div role="alert" className="form-error">
          <p>{error}</p>
          <Button variant="outline" disabled={busy} onClick={() => void load()}>
            {t("Retry")}
          </Button>
        </div>
      )}
    </section>
  );
}
