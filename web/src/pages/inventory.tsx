import { TranslatedText } from "../components/translated-text";
import { useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Package, Plus, X } from "lucide-react";
import type { ProductCreate, ProductPage, ProductView } from "../lib/contracts";
import { previewProducts } from "../lib/fixtures";
import { useResource } from "../lib/resource";
import { useLanguage } from "../lib/i18n";
import { useSession } from "../lib/session";
import { errorMessage, isAmbiguous } from "../lib/api";
import { ProductEditor } from "../components/product-editor";
import { AIAdvisory } from "../components/ai-advisory";
import { useOnline } from "../lib/online";
import { money, toPaisa } from "../lib/money";
import {
  Empty,
  PageHeader,
  Pagination,
  ResourceState,
} from "../components/common";
import { Button } from "../components/ui/button";
import { parseVariantAttributes } from "../../../shared/catalog";

export function Inventory() {
  const [cursor, setCursor] = useState<string | null>(null);
  const result = useResource<ProductPage>(
    `/products?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    previewProducts,
  );
  const { session } = useSession();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [edited, setEdited] = useState<ProductView | null>(null);
  const [pending, setPending] = useState<ProductCreate | null>(null);
  const online = useOnline();
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || busy) return;
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    try {
      const stockText = pending
        ? String(pending.stock)
        : String(data.get("stock"));
      if (!/^\d+$/.test(stockText) || !Number.isSafeInteger(Number(stockText)))
        throw new Error("Stock must be a nonnegative whole number.");
      const price = pending?.price_paisa ?? toPaisa(String(data.get("price")));
      const floor =
        pending?.floor_price_paisa ?? toPaisa(String(data.get("floor")));
      if (floor > price)
        throw new Error("Floor price cannot exceed selling price.");
      const payload = pending ?? {
        name: String(data.get("name")).trim(),
        price_paisa: price,
        floor_price_paisa: floor,
        stock: Number(stockText),
        variant_of: String(data.get("parent") ?? "").trim() || null,
        variant_attributes: parseVariantAttributes(
          String(data.get("attributes") ?? ""),
        ),
      };
      setPending(payload);
      await session.api.request("/products", {
        method: "POST",
        body: payload,
      });
      setOpen(false);
      result.refresh();
    } catch (e) {
      setError(errorMessage(e));
      if (!isAmbiguous(e)) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <PageHeader
        title={t("Inventory")}
        subtitle="Know what you have. Plan what comes next."
      >
        <Button variant="outline" onClick={result.refresh}>
          {t("Refresh")}
        </Button>
        <Button
          disabled={!!session?.preview}
          onClick={() => {
            setOpen(true);
            setPending(null);
            setError("");
          }}
        >
          <Plus size={17} />
          <TranslatedText text={"Add product"} />
        </Button>
      </PageHeader>
      <AIAdvisory
        task="restock"
        productNames={Object.fromEntries(
          (result.data?.items ?? []).map((item) => [item.id, item.name]),
        )}
      />
      <section className="surface">
        <ResourceState
          loading={result.loading}
          error={result.error}
          retry={result.refresh}
        >
          {result.data?.items.length ? (
            <div
              className="table-scroll"
              role="region"
              aria-label={t("Inventory")}
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    {[
                      "Product",
                      "Price",
                      "Available",
                      "Reserved",
                      "Status",
                      "Manage",
                    ].map((v) => (
                      <th key={v}>{t(v)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.data.items.map((product) => (
                    <tr key={product.id}>
                      <td>
                        <div className="customer-cell">
                          <span className="product-thumb small">
                            <Package size={21} />
                          </span>
                          <div>
                            <strong>{product.name}</strong>
                            <span className="table-sub">
                              {product.variant_of
                                ? `Variant of ${product.variant_of}`
                                : product.id}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <bdi>{money(product.price_paisa)}</bdi>
                      </td>
                      <td>{product.available_stock}</td>
                      <td>{product.reserved}</td>
                      <td>
                        <span
                          className={`badge ${product.archived ? "" : product.low_stock ? "badge-amber" : "badge-good"}`}
                        >
                          {t(
                            product.archived
                              ? "Archived"
                              : product.low_stock
                                ? "Low stock"
                                : "In stock",
                          )}
                        </span>
                      </td>
                      <td>
                        <Button
                          variant="outline"
                          disabled={!!session?.preview || !online}
                          aria-label={`${t("Edit")} ${product.name}`}
                          onClick={() => setEdited(product)}
                        >
                          <TranslatedText text={"Edit"} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty />
          )}
        </ResourceState>
        <Pagination
          next={result.data?.next_cursor}
          cursor={cursor}
          onChange={setCursor}
        />
      </section>
      <p className="muted page-scope">
        <TranslatedText
          text={
            "Product creation requires current owner membership. The backend checks your permission."
          }
        />
      </p>
      <Dialog.Root
        open={open}
        onOpenChange={(v) => {
          if (!busy) setOpen(v);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="dialog-content"
            onEscapeKeyDown={(e) => {
              if (busy) e.preventDefault();
            }}
            onPointerDownOutside={(e) => {
              if (busy) e.preventDefault();
            }}
          >
            <Dialog.Title>
              <TranslatedText text={"Add product"} />
            </Dialog.Title>
            <Dialog.Description>
              <TranslatedText
                text={
                  "Owner access required. Enter prices in PKR; they are sent as integer paisa."
                }
              />
            </Dialog.Description>
            <form onSubmit={create} className="form-stack">
              <fieldset disabled={busy || !!pending} className="form-fields">
                <label>
                  <TranslatedText text={"Name"} />
                  <input required name="name" maxLength={200} />
                </label>
                <label>
                  <TranslatedText text={"Selling price (Rs)"} />
                  <input
                    required
                    name="price"
                    inputMode="decimal"
                    pattern="[0-9]+(\.[0-9]{1,2})?"
                  />
                </label>
                <label>
                  <TranslatedText text={"Floor price (Rs)"} />
                  <input
                    required
                    name="floor"
                    inputMode="decimal"
                    pattern="[0-9]+(\.[0-9]{1,2})?"
                  />
                </label>
                <label>
                  <TranslatedText text={"Stock"} />
                  <input
                    required
                    name="stock"
                    inputMode="numeric"
                    pattern="[0-9]+"
                  />
                </label>
                <label>
                  <TranslatedText
                    text={"Base product for this variant (optional)"}
                  />
                  <select name="parent">
                    <option value="">
                      <TranslatedText text={"Base product"} />
                    </option>
                    {result.data?.items
                      .filter(
                        (product) => !product.variant_of && !product.archived,
                      )
                      .map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  <TranslatedText
                    text={"Variant attributes (one Key=Value per line)"}
                  />
                  <textarea
                    name="attributes"
                    maxLength={1000}
                    placeholder={"Size=Large\nFlavor=Chocolate"}
                  />
                </label>
                <p className="muted">
                  <TranslatedText
                    text={
                      "Photos can be uploaded after creating the product. Variant stock is managed separately. Parent choices are from the loaded page."
                    }
                  />
                </p>
              </fieldset>
              {error && (
                <p role="alert" className="form-error">
                  {error}
                </p>
              )}
              <Button disabled={busy || !online}>
                {busy
                  ? t("Submitting…")
                  : pending
                    ? "Retry exact product request"
                    : "Create product"}
              </Button>
            </form>
            <Dialog.Close
              className="dialog-close"
              disabled={busy}
              aria-label={t("Close")}
            >
              <X size={18} />
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {edited && (
        <ProductEditor
          key={edited.id}
          product={edited}
          close={() => setEdited(null)}
          saved={result.refresh}
        />
      )}
    </div>
  );
}
