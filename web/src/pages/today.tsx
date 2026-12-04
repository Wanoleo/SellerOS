import { TranslatedText } from "../components/translated-text";
import {
  SalesHistoryChart,
  SalesHistoryProvider,
} from "../components/reference-charts";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  CheckCheck,
  ChevronRight,
  Clock3,
  CreditCard,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { JobStatusView, Metrics, OrderPage } from "../lib/contracts";
import { previewMetrics, previewOrders } from "../lib/fixtures";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { money } from "../lib/money";
import { PageHeader, ResourceState } from "../components/common";
import { OrdersTable } from "../components/orders-table";
import { Button } from "../components/ui/button";
import { DailyBrief } from "../components/daily-brief";

function TrackedTask({ id }: { id: string }) {
  const task = useResource<JobStatusView | null>(
    `/jobs/${encodeURIComponent(id)}`,
    null,
  );
  return (
    <Link className="work-item" to="/jobs">
      <span className="work-icon">
        <Clock3 size={17} />
      </span>
      <span>
        <strong>
          {task.data?.kind.replaceAll("_", " ") ?? "Background task"}
        </strong>
        <small>
          {task.error
            ? "Open Tasks to review"
            : task.data
              ? task.data.status.replaceAll("_", " ")
              : "Loading status"}
        </small>
      </span>
      <ChevronRight size={15} />
    </Link>
  );
}

export function Today() {
  const metrics = useResource<Metrics>("/metrics", previewMetrics);
  const orders = useResource<OrderPage>("/orders?limit=6", previewOrders);
  const { session, jobs } = useSession();
  const { locale, t } = useLanguage();
  const date = new Intl.DateTimeFormat(locale === "ur" ? "ur-PK" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Karachi",
  }).format(new Date());
  const data = metrics.data;
  const stages = data
    ? [
        {
          label: "Confirmed",
          count: data.counts_by_status.CONFIRMED ?? 0,
          tone: "neutral",
        },
        {
          label: "Held for review",
          count: data.counts_by_status.HELD ?? 0,
          tone: "amber",
        },
        {
          label: "Awaiting approval",
          count: data.counts_by_status.READY_FOR_APPROVAL ?? 0,
          tone: "orange",
        },
        {
          label: "Approved",
          count: data.counts_by_status.APPROVED ?? 0,
          tone: "green",
        },
        {
          label: "Dispatched",
          count: data.counts_by_status.DISPATCHED ?? 0,
          tone: "neutral",
        },
        {
          label: "Delivered",
          count: data.counts_by_status.DELIVERED ?? 0,
          tone: "green",
        },
      ]
    : [];
  return (
    <div className="page today-page studio-dashboard">
      <PageHeader
        title={t("A clear view. A better day.")}
        subtitle={`${date} · ${session?.preview ? "Synthetic design preview" : "Your seller workspace"}`}
      >
        <Button
          variant="outline"
          onClick={() => {
            metrics.refresh();
            orders.refresh();
          }}
        >
          <RefreshCw size={15} />
          <TranslatedText text={"Refresh"} />
        </Button>
        <Button asChild>
          <Link to="/orders/new">
            <Plus size={16} />
            <TranslatedText text={"Create order"} />
          </Link>
        </Button>
      </PageHeader>
      <DailyBrief />
      <ResourceState
        loading={metrics.loading}
        error={metrics.error}
        retry={metrics.refresh}
      >
        {data && (
          <>
            <div className="studio-summary">
              <Link to="/orders" className="revenue-hero">
                <span className="hero-eyebrow">
                  <CreditCard size={17} />
                  <TranslatedText text={"FULFILLED SALES"} />
                  <ArrowUpRight size={18} />
                </span>
                <strong>
                  <bdi>{money(data.fulfilled_revenue_paisa)}</bdi>
                </strong>
                <span>
                  <TranslatedText
                    text={"Recorded fulfilled revenue · all periods"}
                  />
                </span>
                <div className="hero-foot">
                  <ShieldCheck size={15} />
                  <TranslatedText
                    text={
                      "Payment verification and dispatch approval stay separate."
                    }
                  />
                </div>
              </Link>
              <Link to="/payments" className="summary-card attention">
                <span>
                  <TranslatedText text={"Payments to review"} />
                  <ShieldCheck size={17} />
                </span>
                <strong>{data.pending_payment_count}</strong>
                <small>
                  <TranslatedText text={"Check merchant records"} />
                  <ArrowUpRight size={15} />
                </small>
              </Link>
              <Link to="/orders?filter=approval" className="summary-card">
                <span>
                  <TranslatedText text={"Needs your approval"} />
                  <CheckCheck size={17} />
                </span>
                <strong>{data.counts_by_status.READY_FOR_APPROVAL ?? 0}</strong>
                <small>
                  <TranslatedText text={"Your decision comes next"} />
                  <ArrowUpRight size={15} />
                </small>
              </Link>
              <Link to="/orders" className="summary-card">
                <span>
                  <TranslatedText text={"Orders recorded"} />
                  <Package size={17} />
                </span>
                <strong>{data.order_count}</strong>
                <small>
                  <TranslatedText text={"Across your workspace"} />
                  <ArrowUpRight size={15} />
                </small>
              </Link>
            </div>
            <div className="studio-main-grid">
              <section className="surface studio-panel">
                <div className="section-heading">
                  <div>
                    <span className="section-kicker">
                      <TranslatedText text={"ORDER FLOW"} />
                    </span>
                    <h2>
                      <TranslatedText text={"Every order, a clear next step"} />
                    </h2>
                  </div>
                  <Link to="/orders" className="text-link">
                    <TranslatedText text={"View orders"} />
                    <ChevronRight size={15} />
                  </Link>
                </div>
                <p className="muted">
                  <TranslatedText
                    text={
                      "Current order states. Approval, dispatch and delivery are distinct."
                    }
                  />
                </p>
                <div className="pipeline-board">
                  {stages.map((stage, index) => (
                    <div
                      className={`pipeline-stage ${stage.tone}`}
                      key={stage.label}
                    >
                      <span className="pipeline-step">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <strong>{stage.count}</strong>
                      <span>{stage.label}</span>
                      <i
                        style={{
                          width: `${data.order_count && stage.count ? Math.max(4, (stage.count / data.order_count) * 100) : 0}%`,
                        }}
                      />
                    </div>
                  ))}
                </div>
                <div className="pipeline-note">
                  <ShieldCheck size={16} />
                  <span>
                    <TranslatedText
                      text={
                        "Screenshots alone never verify payment. Prepaid orders need matching merchant evidence."
                      }
                    />
                  </span>
                </div>
              </section>
              <section className="surface studio-panel needs-panel">
                <div className="section-heading">
                  <div>
                    <span className="section-kicker">
                      <TranslatedText text={"YOUR NEXT MOVES"} />
                    </span>
                    <h2>
                      <TranslatedText text={"Needs you"} />
                      <span className="attention-dot" />
                    </h2>
                  </div>
                </div>
                <Link to="/payments" className="decision-row">
                  <span className="decision-icon amber">
                    <ShieldCheck size={19} />
                  </span>
                  <span>
                    <strong>
                      <TranslatedText text={"Review payment claims"} />
                    </strong>
                    <small>
                      {data.pending_payment_count
                        ? `${data.pending_payment_count} awaiting review`
                        : "No payment reviews right now"}
                    </small>
                  </span>
                  <ChevronRight size={16} />
                </Link>
                <Link to="/orders?filter=approval" className="decision-row">
                  <span className="decision-icon green">
                    <CheckCheck size={19} />
                  </span>
                  <span>
                    <strong>
                      <TranslatedText text={"Approve the next move"} />
                    </strong>
                    <small>
                      {data.counts_by_status.READY_FOR_APPROVAL ?? 0}{" "}
                      <TranslatedText
                        text={"orders awaiting seller approval"}
                        leading
                      />
                    </small>
                  </span>
                  <ChevronRight size={16} />
                </Link>
                <Link to="/statements" className="decision-row">
                  <span className="decision-icon">
                    <CreditCard size={19} />
                  </span>
                  <span>
                    <strong>
                      <TranslatedText text={"Keep merchant records current"} />
                    </strong>
                    <small>
                      <TranslatedText text={"Import bank or wallet records"} />
                    </small>
                  </span>
                  <ChevronRight size={16} />
                </Link>
              </section>
            </div>
          </>
        )}
      </ResourceState>
      <SalesHistoryProvider>
        <div className="studio-history-grid">
          <SalesHistoryChart variant="bar" />
          <SalesHistoryChart />
        </div>
      </SalesHistoryProvider>
      <div className="studio-lower-grid">
        <section className="surface studio-panel orders-panel">
          <div className="section-heading">
            <div>
              <span className="section-kicker">
                <TranslatedText text={"THE WORKSPACE"} />
              </span>
              <h2>
                <TranslatedText text={"Recent orders"} />
              </h2>
            </div>
            <Link className="text-link" to="/orders">
              <TranslatedText text={"View all"} />
              <ChevronRight size={15} />
            </Link>
          </div>
          <ResourceState
            loading={orders.loading}
            error={orders.error}
            retry={orders.refresh}
          >
            {orders.data && (
              <OrdersTable orders={orders.data.items.slice(0, 6)} />
            )}
          </ResourceState>
        </section>
        <section className="surface studio-panel">
          <div className="section-heading">
            <div>
              <span className="section-kicker">
                <TranslatedText text={"AGENT ACTIVITY"} />
              </span>
              <h2>
                <TranslatedText text={"Tracked work"} />
              </h2>
            </div>
            <Link to="/jobs" className="text-link">
              <TranslatedText text={"Tasks"} />
              <ChevronRight size={15} />
            </Link>
          </div>
          {jobs.length ? (
            jobs.slice(0, 3).map((id) => <TrackedTask key={id} id={id} />)
          ) : (
            <div className="quiet-state">
              <Clock3 size={25} />
              <strong>
                <TranslatedText text={"No tasks tracked in this session"} />
              </strong>
              <p>
                <TranslatedText
                  text={
                    "Sales and investigation results appear after you submit work."
                  }
                />
              </p>
            </div>
          )}
          <p className="muted small-copy">
            <TranslatedText
              text={"Session tasks only, not all background work."}
            />
          </p>
          <Link className="activity-link" to="/activity">
            <TranslatedText text={"Open the audit trail"} />
            <ArrowUpRight size={16} />
          </Link>
        </section>
      </div>
      <div className="bottom-note">
        <span>
          {session?.preview ? "Synthetic preview data" : "Connected workspace"}
        </span>
        <span>
          <TranslatedText text={"Updated"} />{" "}
          {metrics.at?.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }) ?? "—"}
        </span>
      </div>
    </div>
  );
}
