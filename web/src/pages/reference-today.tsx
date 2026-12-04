import { TranslatedText } from "../components/translated-text";
import { Link } from "react-router-dom";
import {
  CheckCheck,
  CreditCard,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  ArrowUpRight,
  CalendarDays,
} from "lucide-react";
import type { Metrics, OrderPage } from "../lib/contracts";
import { previewMetrics, previewOrders } from "../lib/fixtures";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { money } from "../lib/money";
import { PageHeader, ResourceState } from "../components/common";
import { OrdersTable } from "../components/orders-table";
import { Button } from "../components/ui/button";
import {
  OrderStageChart,
  SalesHistoryChart,
  SalesHistoryProvider,
} from "../components/reference-charts";

export function Today() {
  const metrics = useResource<Metrics>("/metrics", previewMetrics);
  const orders = useResource<OrderPage>("/orders?limit=6", previewOrders);
  const { session } = useSession();
  const { t } = useLanguage();
  const data = metrics.data;
  const fulfilled =
    (data?.counts_by_status.DISPATCHED ?? 0) +
    (data?.counts_by_status.DELIVERED ?? 0);
  const approval = data?.counts_by_status.READY_FOR_APPROVAL ?? 0;
  const review = data?.pending_payment_count ?? 0;
  return (
    <div className="page today-page">
      <div className="overview-date">
        <CalendarDays size={14} />
        {new Intl.DateTimeFormat("en-GB", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "Asia/Karachi",
        }).format(new Date())}
        <span>
          <TranslatedText text={"PKT"} />
        </span>
      </div>
      <PageHeader
        eyebrow="YOUR DAILY BRIEF"
        title={session?.preview ? "Hi Amina" : "Your day, in focus."}
        subtitle="A little clarity. A confident next step."
      >
        <Button
          variant="outline"
          onClick={() => {
            metrics.refresh();
            orders.refresh();
          }}
        >
          <RefreshCw size={13} />
          {t("Refresh")}
        </Button>
        <Button asChild>
          <Link to="/orders/new">
            <Plus size={13} />
            <TranslatedText text={"Create order"} />
          </Link>
        </Button>
      </PageHeader>
      <ResourceState
        loading={metrics.loading}
        error={metrics.error}
        retry={metrics.refresh}
      >
        {data && (
          <>
            <section
              className="attention-panel"
              aria-labelledby="attention-title"
            >
              <div className="attention-intro">
                <span className="attention-emblem">
                  <ShieldCheck size={24} />
                </span>
                <div>
                  <p className="attention-kicker">
                    <TranslatedText text={"EVIDENCE BEFORE ACTION"} />
                  </p>
                  <h2 id="attention-title">
                    {review || approval
                      ? "A few things need your eye."
                      : "You're all caught up."}
                  </h2>
                  <p>
                    <TranslatedText
                      text={
                        "Review the evidence. Make the call. Every order leaves with your approval."
                      }
                    />
                  </p>
                </div>
              </div>
              <div className="attention-actions">
                <Link to="/payments">
                  <strong>{review}</strong>
                  <span>
                    <TranslatedText text={"Payments to check"} />
                  </span>
                  <ArrowUpRight size={18} />
                </Link>
                <Link to="/orders?filter=approval">
                  <strong>{approval}</strong>
                  <span>
                    <TranslatedText text={"Orders to approve"} />
                  </span>
                  <ArrowUpRight size={18} />
                </Link>
              </div>
            </section>
            <div className="metrics-strip">
              {[
                {
                  label: "Fulfilled sales",
                  value: money(data.fulfilled_revenue_paisa),
                  note: `${fulfilled} fulfilled orders`,
                  icon: CreditCard,
                  route: "/orders",
                },
                {
                  label: "Orders recorded",
                  value: String(data.order_count),
                  note: "Across your workspace",
                  icon: Package,
                  route: "/orders",
                },
                {
                  label: "Payment reviews",
                  value: String(review),
                  note: "Match with your bank records",
                  icon: ShieldCheck,
                  route: "/payments",
                },
                {
                  label: "Awaiting approval",
                  value: String(approval),
                  note: "Your decision comes next",
                  icon: CheckCheck,
                  route: "/orders?filter=approval",
                },
              ].map(({ label, value, note, icon: Icon, route }, index) => (
                <Link
                  key={label}
                  to={route}
                  className={`metric metric-${index}`}
                >
                  <div className="metric-label">
                    <span>{t(label)}</span>
                    <span className="metric-icon">
                      <Icon size={17} />
                    </span>
                  </div>
                  <strong>
                    <bdi>{value}</bdi>
                  </strong>
                  <div className="metric-bottom">
                    <small>{note}</small>
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </div>
                </Link>
              ))}
            </div>
            <SalesHistoryProvider>
              <div className="crm-chart-grid">
                <OrderStageChart metrics={data} />
                <SalesHistoryChart variant="bar" />
                <SalesHistoryChart />
              </div>
            </SalesHistoryProvider>
          </>
        )}
      </ResourceState>
      <div className="crm-lower-grid">
        <section className="orders-panel">
          <div className="section-heading">
            <div>
              <h2>
                <TranslatedText text={"Orders at a glance"} />
              </h2>
              <p className="muted">
                <TranslatedText
                  text={"Check the payment. Know the next step."}
                />
              </p>
            </div>
            <Link className="text-link" to="/orders">
              <TranslatedText text={"View all orders"} />
            </Link>
          </div>
          <ResourceState
            loading={orders.loading}
            error={orders.error}
            retry={orders.refresh}
          >
            {orders.data && (
              <OrdersTable compact orders={orders.data.items.slice(0, 6)} />
            )}
          </ResourceState>
        </section>
        <aside className="crm-tasks">
          <h2>
            <TranslatedText text={"Keep things moving"} />
          </h2>
          <p className="muted">
            <TranslatedText text={"Shortcuts for your day"} />
          </p>
          <Link className="crm-task-row" to="/payments">
            <span
              className={`task-box ${review === 0 ? "done" : ""}`}
              aria-hidden="true"
            />
            <span>
              <TranslatedText text={"Check customer payments"} />
            </span>
            <strong>{data ? review : "—"}</strong>
          </Link>
          <Link className="crm-task-row" to="/orders?filter=approval">
            <span
              className={`task-box ${approval === 0 ? "done" : ""}`}
              aria-hidden="true"
            />
            <span>
              <TranslatedText text={"Approve orders for dispatch"} />
            </span>
            <strong>{data ? approval : "—"}</strong>
          </Link>
          <Link className="crm-task-row" to="/conversations">
            <span className="task-box" aria-hidden="true" />
            <span>
              <TranslatedText text={"Check conversations"} />
            </span>
          </Link>
          <Link className="crm-task-row" to="/jobs">
            <span className="task-box" aria-hidden="true" />
            <span>
              <TranslatedText text={"Check task progress"} />
            </span>
          </Link>
          <div className="trust-caption">
            <ShieldCheck size={14} />
            <p>
              {t("Screenshots alone never verify payment.")}{" "}
              <TranslatedText
                text={"Match your bank records, then decide what happens next."}
                leading
              />
            </p>
          </div>
        </aside>
      </div>
      <div className="bottom-note">
        <span>
          {t("Last refreshed")}{" "}
          {metrics.at?.toLocaleTimeString("en-PK", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Asia/Karachi",
          }) ?? "—"}
        </span>
        <Link to="/copilot">
          <TranslatedText text={"Ask SellerOS about your business"} />
        </Link>
      </div>
    </div>
  );
}
