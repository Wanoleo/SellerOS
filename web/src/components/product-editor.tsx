import { useLanguage } from "../lib/i18n";
import { TranslatedText } from "./translated-text";
import { useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ProductUpdateRequest, ProductView } from "../lib/contracts";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { errorMessage, isAmbiguous } from "../lib/api";
import { toPaisa } from "../lib/money";
import { Button } from "./ui/button";
import { PhotoUpload } from "./photo-upload";
import { parseVariantAttributes, variantText } from "../../../shared/catalog";

function decimal(paisa: number) {
  return `${BigInt(paisa) / 100n}.${(BigInt(paisa) % 100n).toString().padStart(2, "0")}`;
}
export function ProductEditor({
  product,
  close,
  saved,
}: {
  product: ProductView;
  close: () => void;
  saved: () => void;
}) {
  const { t } = useLanguage();

  const { session } = useSession();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ProductUpdateRequest | null>(null);
  const [error, setError] = useState("");
  const [photos, setPhotos] = useState<string[]>(
    product.photo_evidence_ids ?? [],
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || busy || !online) return;
    const form = new FormData(event.currentTarget);
    setError("");
    try {
      const payload: ProductUpdateRequest = pending ?? {
        name: String(form.get("name")).trim(),
        price_paisa: toPaisa(String(form.get("price"))),
        floor_price_paisa: toPaisa(String(form.get("floor"))),
        stock: Number(form.get("stock")),
        low_stock_threshold: Number(form.get("threshold")),
        unit_cost_paisa: String(form.get("cost")).trim()
          ? toPaisa(String(form.get("cost")))
          : null,
        archived: form.get("archived") === "on",
        photo_evidence_ids: photos,
        variant_of: product.variant_of ?? null,
        variant_attributes: parseVariantAttributes(
          String(form.get("attributes") ?? ""),
        ),
        expected_version: product.version,
      };
      if (
        !Number.isSafeInteger(payload.stock) ||
        !Number.isSafeInteger(payload.low_stock_threshold) ||
        payload.stock < product.reserved ||
        payload.floor_price_paisa > payload.price_paisa
      )
        throw new Error(
          "Check whole stock/threshold values, reserved stock and the floor price.",
        );
      setPending(payload);
      setBusy(true);
      await session.api.request(`/products/${encodeURIComponent(product.id)}`, {
        method: "PUT",
        body: payload,
      });
      saved();
      close();
    } catch (e) {
      setError(errorMessage(e));
      if (!isAmbiguous(e)) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content">
          <Dialog.Title>
            <TranslatedText text={"Edit product"} />
          </Dialog.Title>
          <Dialog.Description>
            <TranslatedText text={"Owner access required. Version"} trailing />
            {product.version}; {product.reserved}{" "}
            <TranslatedText
              text={
                "units currently reserved. The server rechecks before saving."
              }
            />
          </Dialog.Description>
          <form className="form-stack" onSubmit={submit}>
            <label>
              <TranslatedText text={"Name"} />
              <input
                name="name"
                required
                maxLength={200}
                defaultValue={product.name}
                readOnly={!!pending}
              />
            </label>
            <label>
              <TranslatedText text={"Selling price (Rs)"} />
              <input
                name="price"
                required
                inputMode="decimal"
                defaultValue={decimal(product.price_paisa)}
                readOnly={!!pending}
              />
            </label>
            <label>
              <TranslatedText text={"Floor price (Rs)"} />
              <input
                name="floor"
                required
                inputMode="decimal"
                defaultValue={decimal(product.floor_price_paisa)}
                readOnly={!!pending}
              />
            </label>
            <label>
              <TranslatedText text={"Unit cost (Rs, optional)"} />
              <input
                name="cost"
                inputMode="decimal"
                defaultValue={
                  product.unit_cost_paisa === null ||
                  product.unit_cost_paisa === undefined
                    ? ""
                    : decimal(product.unit_cost_paisa)
                }
                readOnly={!!pending}
              />
            </label>
            <label>
              <TranslatedText text={"Total stock"} />
              <input
                name="stock"
                type="number"
                required
                min={product.reserved}
                step={1}
                defaultValue={product.stock}
                readOnly={!!pending}
              />
            </label>
            <label>
              <TranslatedText text={"Low-stock threshold"} />
              <input
                name="threshold"
                type="number"
                required
                min={0}
                step={1}
                defaultValue={product.low_stock_threshold ?? 3}
                readOnly={!!pending}
              />
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                name="archived"
                defaultChecked={product.archived}
                disabled={!!pending}
              />
              <TranslatedText
                text={
                  "Archive this product for new orders. Existing history is retained."
                }
              />
            </label>
            <fieldset disabled={busy || !!pending}>
              <legend>
                <TranslatedText text={"Catalog photos ("} />
                {photos.length}/8)
              </legend>
              {photos.map((id) => (
                <div key={id}>
                  <code>{id}</code>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setPhotos((current) =>
                        current.filter((value) => value !== id),
                      )
                    }
                  >
                    <TranslatedText text={"Remove photo"} />
                  </Button>
                </div>
              ))}
              <PhotoUpload
                disabled={photos.length >= 8 || busy || !!pending}
                uploaded={(id) =>
                  setPhotos((current) =>
                    [...new Set([...current, id])].slice(0, 8),
                  )
                }
              />
            </fieldset>
            {product.variant_of && (
              <label>
                <TranslatedText
                  text={"Variant attributes (one Key=Value per line)"}
                />
                <textarea
                  name="attributes"
                  maxLength={1000}
                  defaultValue={variantText(product.variant_attributes ?? {})}
                  readOnly={busy || !!pending}
                />
              </label>
            )}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <Button disabled={busy || !online}>
              {busy
                ? "Saving…"
                : pending
                  ? "Retry exact product update"
                  : "Save product"}
            </Button>
          </form>
          <Dialog.Close
            className="dialog-close"
            aria-label={t("Close")}
            disabled={busy}
          >
            <X size={18} />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
