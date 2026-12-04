import { TranslatedText } from "../components/translated-text";
import { useDirectory } from "../lib/directory";
import { previewProducts } from "../lib/fixtures";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ChevronLeft,
  LockKeyhole,
  Package,
  ShieldCheck,
  Truck,
  X,
} from "lucide-react";
import type { GraphView, OrderView } from "../lib/contracts";
import { EvidenceMap } from "../components/evidence-map";
import { previewGraph, previewOrders } from "../lib/fixtures";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { errorMessage } from "../lib/api";
import { money } from "../lib/money";
import { useOnline } from "../lib/online";
import { Avatar, Badge, Empty, ResourceState } from "../components/common";
import { customerName } from "../components/orders-table";
import { Button } from "../components/ui/button";
import { ReceiptIntake } from "../components/receipt-intake";
import { PaymentRecheck } from "../components/payment-recheck";
import { PackingSlip } from "../components/packing-slip";
import { ReceiptObservations } from "../components/receipt-observations";
import { OrderConversationLink } from "../components/order-conversation-link";

type ShipmentRecord = {
  order_id?: string;
  courier?: string;
  carrier?: string;
  tracking_number?: string;
  tracking_id?: string;
  simulated?: boolean;
  approved_at?: string;
  dispatched_at?: string;
  delivered_at?: string;
  status?: string;
};

type Action = "approve-dispatch" | "dispatch" | "cancel" | "deliver";
const actionLabels: Record<Action, string> = {
  "approve-dispatch": "Approve dispatch",
  dispatch: "Simulate dispatch",
  cancel: "Cancel order",
  deliver: "Mark simulated delivery",
};
const consequences: Record<Action, string> = {
  "approve-dispatch":
    "Record your human approval for this exact order and evidence version. This does not dispatch the order.",
  dispatch:
    "Create a simulated shipment and consume reserved stock. No real courier will be contacted.",
  cancel:
    "Cancel this order and release its reserved stock. This does not issue a refund.",
  deliver:
    "Record delivery for this simulated shipment. No real courier or customer will be contacted.",
};

function formatShipmentTimestamp(value?: string) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-PK", { timeZone: "Asia/Karachi" });
}

export function OrderDetail() {
  const { id = "" } = useParams();
  const { session } = useSession();
  const directory = useDirectory();
  const displayName = (cid: string) =>
    session?.preview
      ? customerName(cid, true)
      : (directory.customers[cid] ?? `Customer ${cid.slice(0, 8)}`);
  const { t } = useLanguage();
  const online = useOnline();
  const fixture = previewOrders.items.find((o) => o.id === id);
  const order = useResource<OrderView | undefined>(
    `/orders/${encodeURIComponent(id)}`,
    fixture,
  );
  const graph = useResource<GraphView>(
    `/graph?order_id=${encodeURIComponent(id)}`,
    previewGraph,
  );
  const current = order.data;
  const hasShipment =
    !!current && ["DISPATCHED", "DELIVERED"].includes(current.status);
  const previewShipment: ShipmentRecord | undefined =
    session?.preview && hasShipment
      ? {
          order_id: current.id,
          courier: "SimulatedCourier",
          simulated: true,
          tracking_number: `SIM-${current.id}`,
          dispatched_at: current.confirmed_at ?? undefined,
          status: current.status,
        }
      : undefined;
  const shipment = useResource<ShipmentRecord | undefined>(
    hasShipment ? `/orders/${encodeURIComponent(id)}/shipment` : null,
    previewShipment,
  );

  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const paymentReady =
    !!current &&
    (current.payment_mode === "COD" || current.payment_status === "VERIFIED");

  async function confirm() {
    if (!action || !current || !session?.api || !navigator.onLine || busy)
      return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await session.api.request(`/orders/${encodeURIComponent(id)}/${action}`, {
        method: "POST",
        body: { expected_version: current.version },
      });
      setSuccess(`${t(actionLabels[action])}: confirmed by server.`);
      setAction(null);
      order.refresh();
      graph.refresh();
      shipment.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page detail-page">
      <Link className="back-link" to="/orders">
        <ChevronLeft size={16} />
        {t("Orders")}
      </Link>
      <ResourceState
        loading={order.loading}
        error={order.error}
        retry={order.refresh}
      >
        {current ? (
          <>
            <div className="page-heading">
              <div>
                <p className="eyebrow">{t("ORDER DETAILS")}</p>
                <h1>
                  {t("Order")} <bdi>#{current.id}</bdi>
                </h1>
                <div className="detail-badges">
                  <Badge value={current.payment_status} />
                  <Badge value={current.status} />
                  <span className="muted">
                    {t("Version")} {current.version}
                  </span>
                </div>
              </div>
              <Button
                variant="outline"
                onClick={() => {
                  order.refresh();
                  graph.refresh();
                  shipment.refresh();
                  setError("");
                }}
              >
                {t("Refresh")}
              </Button>
            </div>
            {success && (
              <p className="success-banner" role="status">
                {success}
              </p>
            )}
            {error && (
              <p role="alert" className="error-panel">
                {error}
              </p>
            )}
            <div className="detail-grid">
              <div>
                <section className="surface detail-section">
                  <h2>{t("Customer")}</h2>
                  <div className="customer-detail">
                    <Avatar
                      size="large"
                      name={displayName(current.customer_id)}
                    />
                    <div>
                      <h3>{displayName(current.customer_id)}</h3>
                      <span className="muted">
                        {current.payment_mode === "COD"
                          ? t("Cash on delivery")
                          : t("Prepaid order")}
                      </span>
                    </div>
                  </div>
                  <h2>{t("Items")}</h2>
                  {current.items.map((item, i) => (
                    <div key={`${item.product_id}-${i}`} className="item-row">
                      <span className="product-thumb">
                        <Package size={24} strokeWidth={1.3} />
                      </span>
                      <div>
                        <strong title={item.product_id}>
                          {(session?.preview
                            ? previewProducts.items.find(
                                (p) => p.id === item.product_id,
                              )?.name
                            : directory.products[item.product_id]) ??
                            `Product ${item.product_id.slice(0, 8)}`}
                        </strong>
                        <p className="muted">
                          {item.quantity} ×{" "}
                          <bdi>{money(item.unit_price_paisa)}</bdi>
                        </p>
                      </div>
                    </div>
                  ))}
                  <div className="total-row">
                    <span>{t("Total")}</span>
                    <strong>
                      <bdi>{money(current.total_paisa)}</bdi>
                    </strong>
                  </div>
                </section>

                {hasShipment && (
                  <section className="surface detail-section">
                    <div className="section-heading">
                      <h2>
                        <Truck size={18} /> {t("Simulated shipment")}
                      </h2>
                      <span className="badge badge-amber">
                        <TranslatedText text={"Simulated"} />
                      </span>
                    </div>
                    <p className="muted">
                      {t("Courier and channel actions are simulated.")}
                    </p>
                    <ResourceState
                      loading={shipment.loading}
                      error={shipment.error}
                      retry={shipment.refresh}
                    >
                      {shipment.data && (
                        <dl>
                          <div>
                            <dt>
                              <TranslatedText text={"Courier"} />
                            </dt>
                            <dd>
                              <bdi>
                                {shipment.data.courier ??
                                  shipment.data.carrier ??
                                  "SimulatedCourier"}
                              </bdi>
                            </dd>
                          </div>
                          {(shipment.data.tracking_number ??
                            shipment.data.tracking_id) && (
                            <div>
                              <dt>{t("Tracking number")}</dt>
                              <dd>
                                <bdi>
                                  {shipment.data.tracking_number ??
                                    shipment.data.tracking_id}
                                </bdi>
                              </dd>
                            </div>
                          )}
                          {shipment.data.approved_at && (
                            <div>
                              <dt>{t("Approved at")}</dt>
                              <dd>
                                <time dateTime={shipment.data.approved_at}>
                                  {formatShipmentTimestamp(
                                    shipment.data.approved_at,
                                  )}
                                </time>
                              </dd>
                            </div>
                          )}
                          {shipment.data.dispatched_at && (
                            <div>
                              <dt>{t("Dispatched at")}</dt>
                              <dd>
                                <time dateTime={shipment.data.dispatched_at}>
                                  {formatShipmentTimestamp(
                                    shipment.data.dispatched_at,
                                  )}
                                </time>
                              </dd>
                            </div>
                          )}
                          {shipment.data.delivered_at && (
                            <div>
                              <dt>{t("Delivered at")}</dt>
                              <dd>
                                <time dateTime={shipment.data.delivered_at}>
                                  {formatShipmentTimestamp(
                                    shipment.data.delivered_at,
                                  )}
                                </time>
                              </dd>
                            </div>
                          )}
                        </dl>
                      )}
                    </ResourceState>
                  </section>
                )}

                <section className="surface detail-section">
                  <h2>{t("Evidence and findings")}</h2>
                  <p className="muted">
                    {t("Screenshots alone never verify payment.")}
                  </p>
                  <ResourceState
                    loading={graph.loading}
                    error={graph.error}
                    retry={graph.refresh}
                  >
                    {graph.data && (
                      <>
                        {graph.data.backfill_required && (
                          <p className="info-banner">
                            <TranslatedText
                              text={
                                "Historical graph backfill is required. Current server state remains authoritative."
                              }
                            />
                          </p>
                        )}
                        {session?.preview &&
                        current.payment_status !== "CONFLICT" ? (
                          <p className="empty-copy">
                            <TranslatedText
                              text={
                                "This synthetic order has no conflict findings."
                              }
                            />
                          </p>
                        ) : (
                          graph.data.explanations.map((text, i) => (
                            <div className="finding" key={i}>
                              <ShieldCheck size={18} />
                              <p>{text}</p>
                            </div>
                          ))
                        )}
                        {!graph.data.explanations.length && (
                          <p className="empty-copy">
                            <TranslatedText
                              text={"No findings returned for this order."}
                            />
                          </p>
                        )}
                        <EvidenceMap graph={graph.data} />
                        {graph.data.nodes.map((node) => (
                          <div key={node.id} className="evidence-row">
                            <strong>{node.label}</strong>
                            <span>
                              {node.kind} · {node.source}
                            </span>
                          </div>
                        ))}
                        {graph.data.edges.length > 0 && (
                          <details>
                            <summary>
                              <TranslatedText
                                text={"Evidence relationships ("}
                              />
                              {graph.data.edges.length})
                            </summary>
                            {graph.data.edges.map((edge) => (
                              <p key={edge.id} className="relationship">
                                {edge.from_id} · {edge.kind} · {edge.to_id}
                                <br />
                                {edge.basis}
                              </p>
                            ))}
                          </details>
                        )}
                      </>
                    )}
                  </ResourceState>
                </section>
              </div>
              <aside>
                <ReceiptObservations
                  key={`observations-${current.id}`}
                  evidenceIds={(graph.data?.nodes ?? [])
                    .filter((node) => node.kind === "receipt")
                    .map((node) => node.ref_id)}
                />
                <PackingSlip
                  key={`${current.id}-${current.version}`}
                  order={current}
                />
                {!session?.preview && (
                  <OrderConversationLink
                    key={`${current.id}-${current.version}`}
                    order={current}
                    linked={graph.refresh}
                  />
                )}
                {current.payment_mode === "PREPAID" &&
                  [
                    "CONFIRMED",
                    "HELD",
                    "READY_FOR_APPROVAL",
                    "APPROVED",
                  ].includes(current.status) &&
                  [
                    ...new Set(
                      (graph.data?.nodes ?? [])
                        .filter((node) => node.kind === "claim")
                        .map((node) => node.ref_id),
                    ),
                  ].map((claimId) => (
                    <PaymentRecheck
                      key={`${current.id}:${current.evidence_version}:${claimId}`}
                      order={current}
                      claimId={claimId}
                      onReviewed={() => {
                        order.refresh();
                        graph.refresh();
                        setSuccess(
                          "Reviewed claim recorded. Payment will be checked against merchant records; dispatch remains a separate approval.",
                        );
                      }}
                    />
                  ))}
                {current.payment_mode === "PREPAID" &&
                  !["DISPATCHED", "DELIVERED", "CANCELLED", "EXPIRED"].includes(
                    current.status,
                  ) && (
                    <ReceiptIntake
                      key={current.id}
                      order={current}
                      onAttached={(kind) => {
                        setSuccess(
                          kind === "claim"
                            ? "Payment claim recorded. Merchant records and investigation are still required before approval."
                            : "Receipt accepted for background investigation. Track it from Tasks.",
                        );
                        order.refresh();
                        graph.refresh();
                      }}
                    />
                  )}
                <section className="surface detail-section action-panel">
                  <span className="note-icon">
                    <ShieldCheck size={22} />
                  </span>
                  <h2>{t("Your next safe action")}</h2>
                  <p className="muted">
                    {current.status === "DELIVERED"
                      ? "This simulated order is complete."
                      : current.status === "DISPATCHED"
                        ? "The simulated shipment can be marked delivered."
                        : current.status === "APPROVED"
                          ? "Human approval is recorded. Simulated dispatch is the next action."
                          : paymentReady
                            ? "Review this order before approving dispatch."
                            : t(
                                "Matching records is required before a prepaid payment can be verified.",
                              )}
                  </p>
                  <Button asChild variant="outline">
                    <Link to="/statements">{t("Merchant records")}</Link>
                  </Button>
                  <Button
                    disabled={
                      !online ||
                      !!session?.preview ||
                      !paymentReady ||
                      current.status !== "READY_FOR_APPROVAL"
                    }
                    onClick={() => {
                      setAction("approve-dispatch");
                      setError("");
                    }}
                  >
                    <LockKeyhole size={15} />
                    {t("Approve dispatch")}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={
                      !online ||
                      !!session?.preview ||
                      !paymentReady ||
                      current.status !== "APPROVED"
                    }
                    onClick={() => {
                      setAction("dispatch");
                      setError("");
                    }}
                  >
                    {t("Simulate dispatch")}
                  </Button>
                  {["DRAFT", "CONFIRMED", "HELD"].includes(current.status) && (
                    <Button
                      variant="ghost"
                      disabled={!online || !!session?.preview}
                      onClick={() => {
                        setAction("cancel");
                        setError("");
                      }}
                    >
                      {t("Cancel order")}
                    </Button>
                  )}
                  {current.status === "DISPATCHED" && (
                    <Button
                      variant="outline"
                      disabled={!online || !!session?.preview}
                      onClick={() => {
                        setAction("deliver");
                        setError("");
                      }}
                    >
                      {t("Mark simulated delivery")}
                    </Button>
                  )}
                  <small>
                    {session?.preview
                      ? t("Read-only preview")
                      : "Every action is rechecked by the server."}
                  </small>
                  <p className="simulation-note">
                    {t("Courier and channel actions are simulated.")}
                  </p>
                </section>
              </aside>
            </div>
          </>
        ) : (
          <Empty />
        )}
      </ResourceState>
      <Dialog.Root
        open={!!action}
        onOpenChange={(open) => {
          if (!open && !busy) setAction(null);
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
              {action ? t(actionLabels[action]) : t("Confirm action")}
            </Dialog.Title>
            <Dialog.Description>
              {action && consequences[action]}
            </Dialog.Description>
            <p className="confirmation-record">
              {t("Order")} <bdi>#{current?.id}</bdi> · {t("Version")}{" "}
              {current?.version} ·{" "}
              <bdi>{current && money(current.total_paisa)}</bdi>
            </p>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <div className="dialog-actions">
              <Button
                variant="outline"
                onClick={() => setAction(null)}
                disabled={busy}
              >
                {t("Go back")}
              </Button>
              <Button onClick={confirm} disabled={busy || !online}>
                {t(busy ? "Submitting…" : "Confirm action")}
              </Button>
            </div>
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
    </div>
  );
}
