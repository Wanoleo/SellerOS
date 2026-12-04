import { useLanguage } from "../lib/i18n";
import { TranslatedText } from "../components/translated-text";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import type {
  OrderLine,
  OrderRequest,
  OrderView,
  ProductPage,
} from "../lib/contracts";
import { previewProducts } from "../lib/fixtures";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { errorMessage, isAmbiguous } from "../lib/api";
import { money } from "../lib/money";
import { PageHeader, Pagination, ResourceState } from "../components/common";
import { Button } from "../components/ui/button";

export function NewOrder() {
  const { t } = useLanguage();

  const { session } = useSession();
  const navigate = useNavigate();
  const online = useOnline();
  const [cursor, setCursor] = useState<string | null>(null);
  const products = useResource<ProductPage>(
    `/products?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    previewProducts,
  );
  const [lines, setLines] = useState<OrderLine[]>([
    { product_id: "", quantity: 1 },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [pending, setPending] = useState<OrderRequest | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || busy || !online) return;
    const form = new FormData(event.currentTarget);
    setError("");
    if (
      lines.some(
        (line) =>
          !line.product_id ||
          !Number.isSafeInteger(line.quantity) ||
          line.quantity < 1 ||
          line.quantity > 10000,
      )
    ) {
      setError(
        "Choose a product and a whole quantity from 1 to 10,000 for each line.",
      );
      return;
    }
    if (new Set(lines.map((line) => line.product_id)).size !== lines.length) {
      setError("Combine duplicate products into a single line.");
      return;
    }
    setBusy(true);
    try {
      const payload: OrderRequest = pending ?? {
        customer_id: String(form.get("customer")).trim(),
        items: lines,
        payment_mode:
          String(form.get("payment_mode")) === "COD" ? "COD" : "PREPAID",
        confirmed: true,
      };
      setPending(payload);
      const order = await session.api.request<OrderView>("/orders", {
        method: "POST",
        body: payload,
      });
      navigate(`/orders/${encodeURIComponent(order.id)}`);
    } catch (e) {
      setError(errorMessage(e));
      setUncertain(isAmbiguous(e));
      if (!isAmbiguous(e)) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page narrow-page">
      <PageHeader
        title={t("Create order")}
        subtitle="Confirm the request. The server calculates the price and reserves stock."
      />
      <section className="surface detail-section">
        <form className="form-stack" onSubmit={submit}>
          <label>
            <TranslatedText text={"Customer ID"} />
            <input
              name="customer"
              maxLength={128}
              pattern="[A-Za-z0-9_-]+"
              required
              disabled={busy || uncertain}
            />
          </label>
          <Link className="text-link" to="/customers">
            <TranslatedText text={"Manage customer profiles"} />
          </Link>
          <label>
            <TranslatedText text={"Payment method"} />
            <select name="payment_mode" disabled={busy || uncertain}>
              <option value="PREPAID">
                <TranslatedText text={"Prepaid — merchant match required"} />
              </option>
              <option value="COD">
                <TranslatedText
                  text={"Cash on delivery — human approval still required"}
                />
              </option>
            </select>
          </label>
          <ResourceState
            loading={products.loading}
            error={products.error}
            retry={products.refresh}
          >
            {products.data && (
              <>
                {lines.map((line, index) => (
                  <div className="order-line-form" key={index}>
                    <label>
                      <TranslatedText text={"Product"} trailing />
                      {index + 1}
                      <select
                        value={line.product_id}
                        required
                        disabled={busy || uncertain}
                        onChange={(event) =>
                          setLines((values) =>
                            values.map((v, i) =>
                              i === index
                                ? { ...v, product_id: event.target.value }
                                : v,
                            ),
                          )
                        }
                      >
                        <option value="">
                          <TranslatedText
                            text={"Choose from this catalog page"}
                          />
                        </option>
                        {products
                          .data!.items.filter((p) => !p.archived)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} · {money(p.price_paisa)} ·{" "}
                              {p.available_stock}{" "}
                              <TranslatedText text={"available"} leading />
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      <TranslatedText text={"Quantity"} />
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        step={1}
                        value={line.quantity}
                        disabled={busy || uncertain}
                        required
                        onChange={(event) =>
                          setLines((values) =>
                            values.map((v, i) =>
                              i === index
                                ? { ...v, quantity: Number(event.target.value) }
                                : v,
                            ),
                          )
                        }
                      />
                    </label>
                    {lines.length > 1 && (
                      <Button
                        variant="ghost"
                        type="button"
                        size="icon"
                        aria-label={`Remove line ${index + 1}`}
                        disabled={busy || uncertain}
                        onClick={() =>
                          setLines((values) =>
                            values.filter((_, i) => i !== index),
                          )
                        }
                      >
                        <Trash2 size={16} />
                      </Button>
                    )}
                  </div>
                ))}
                <Button
                  variant="outline"
                  type="button"
                  disabled={busy || uncertain || lines.length >= 100}
                  onClick={() =>
                    setLines((values) => [
                      ...values,
                      { product_id: "", quantity: 1 },
                    ])
                  }
                >
                  <Plus size={15} />
                  <TranslatedText text={"Add item"} />
                </Button>
              </>
            )}
          </ResourceState>
          <Pagination
            cursor={cursor}
            next={products.data?.next_cursor}
            onChange={(next) => {
              if (!busy && !uncertain) {
                setLines([{ product_id: "", quantity: 1 }]);
                setCursor(next);
              }
            }}
          />
          <p className="muted">
            <TranslatedText
              text={
                "Changing catalog pages resets the selected lines. Prices shown are catalog prices; the confirmed order total always comes from the server."
              }
            />
          </p>
          <label className="checkbox-label">
            <input
              type="checkbox"
              required
              name="confirmation"
              disabled={busy}
            />
            <TranslatedText
              text={
                "I confirm the customer requested these products and authorize the stock reservation."
              }
            />
          </label>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          {uncertain && (
            <p className="info-banner">
              <TranslatedText
                text={
                  "The result is uncertain. Inputs are locked so the same payload can be retried safely. Check the order list before leaving this page."
                }
              />
            </p>
          )}
          <Button
            disabled={busy || !online || !!session?.preview || products.loading}
          >
            {busy
              ? "Confirming…"
              : uncertain
                ? "Retry exact order request"
                : "Confirm order and reserve stock"}
          </Button>
        </form>
      </section>
    </div>
  );
}
