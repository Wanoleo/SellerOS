import { TranslatedText } from "../components/translated-text";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Search, ShieldCheck } from "lucide-react";
import type { OrderPage } from "../lib/contracts";
import { previewOrders } from "../lib/fixtures";
import { useResource } from "../lib/resource";
import { useLanguage } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { PageHeader, Pagination, ResourceState } from "../components/common";
import { OrdersTable } from "../components/orders-table";

export function Orders({ payments = false }: { payments?: boolean }) {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("q") ?? "");
  const incomingSearch = params.get("q") ?? "";
  useEffect(() => {
    setSearch(incomingSearch);
  }, [incomingSearch]);
  const [cursor, setCursor] = useState<string | null>(null);
  const result = useResource<OrderPage>(
    `/orders?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    previewOrders,
  );
  const { t } = useLanguage();
  const filter = payments ? "review" : (params.get("filter") ?? "all");
  const orders =
    result.data?.items.filter((o) => {
      const matches =
        filter === "all" ||
        (filter === "review" &&
          o.payment_mode === "PREPAID" &&
          o.payment_status !== "VERIFIED" &&
          !["CANCELLED", "EXPIRED"].includes(o.status)) ||
        (filter === "verified" && o.payment_status === "VERIFIED") ||
        (filter === "approval" && o.status === "READY_FOR_APPROVAL");
      return (
        matches &&
        `${o.id} ${o.customer_id}`.toLowerCase().includes(search.toLowerCase())
      );
    }) ?? [];
  return (
    <div className="page">
      <PageHeader
        title={payments ? "Payment review" : "Orders"}
        subtitle={
          payments
            ? "Matching records is required before a prepaid payment can be verified."
            : "Every order. A clear next step."
        }
      >
        {!payments && (
          <Button asChild>
            <Link to="/orders/new">
              <TranslatedText text={"Create order"} />
            </Link>
          </Button>
        )}
        <Button variant="outline" onClick={result.refresh}>
          {t("Refresh")}
        </Button>
      </PageHeader>
      {payments && (
        <div className="info-banner">
          <ShieldCheck size={20} />
          <div>
            <strong>{t("Screenshots alone never verify payment.")}</strong>
            <p>
              <TranslatedText
                text={
                  "Review the order findings and confirm a matching merchant record."
                }
              />
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/statements">{t("Merchant records")}</Link>
          </Button>
        </div>
      )}
      <section className="surface">
        <div className="list-toolbar">
          <div className="filter-tabs" aria-label={t("Order filters")}>
            {(payments
              ? [["review", "Needs review"]]
              : [
                  ["all", "All orders"],
                  ["review", "Needs review"],
                  ["verified", "Verified"],
                  ["approval", "Awaiting approval"],
                ]
            ).map(([key, label]) => (
              <button
                className={filter === key ? "selected" : ""}
                key={key}
                onClick={() => setParams(key === "all" ? {} : { filter: key! })}
              >
                {t(label!)}
              </button>
            ))}
          </div>
          <label className="search-input">
            <Search size={16} />
            <span className="sr-only">{t("Search this page")}</span>
            <input
              placeholder={t("Search this page")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        <p className="page-scope">
          <TranslatedText
            text={"Search and filters apply to the loaded page."}
          />
        </p>
        <ResourceState
          loading={result.loading}
          error={result.error}
          retry={result.refresh}
        >
          {result.data && <OrdersTable orders={orders} />}
        </ResourceState>
        <Pagination
          next={result.data?.next_cursor}
          cursor={cursor}
          onChange={setCursor}
        />
      </section>
    </div>
  );
}
