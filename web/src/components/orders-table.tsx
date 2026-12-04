import { useDirectory } from "../lib/directory";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import type { OrderView } from "../lib/contracts";
import { money } from "../lib/money";
import { names } from "../lib/fixtures";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { Avatar, Badge, Empty, statusText } from "./common";

export function customerName(id: string, preview: boolean) {
  return preview ? (names[id] ?? id) : id;
}
export function OrdersTable({
  orders,
  compact = false,
}: {
  orders: OrderView[];
  compact?: boolean;
}) {
  const { session } = useSession();
  const { t } = useLanguage();
  const directory = useDirectory();
  const displayName = (id: string) =>
    session?.preview
      ? customerName(id, true)
      : (directory.customers[id] ?? `Customer ${id.slice(0, 8)}`);
  if (!orders.length) return <Empty text="No matching orders" />;
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {(compact
              ? ["Order", "Customer", "Payment", "Total"]
              : ["Order", "Customer", "Payment", "Total", "Status"]
            ).map((label) => (
              <th key={label}>{t(label)}</th>
            ))}
            {!compact && (
              <th>
                <span className="sr-only">{t("Order")}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td>
                <Link
                  className="order-id"
                  to={`/orders/${encodeURIComponent(order.id)}`}
                  title={`Order #${order.id}`}
                  aria-label={`#${order.id}`}
                >
                  <bdi>
                    #
                    {order.id.length > 12
                      ? order.id.slice(0, 8).toUpperCase()
                      : order.id}
                  </bdi>
                </Link>
                <span className="table-sub">
                  {compact
                    ? t(statusText(order.status))
                    : `${order.items.length} ${t("Items").toLowerCase()}`}
                </span>
              </td>
              <td>
                <div className="customer-cell">
                  <Avatar name={displayName(order.customer_id)} />
                  <span>{displayName(order.customer_id)}</span>
                </div>
              </td>
              <td>
                <Badge value={order.payment_status} />
              </td>
              <td className="amount">
                <bdi>{money(order.total_paisa)}</bdi>
              </td>
              {!compact && (
                <td>
                  <Badge value={order.status} />
                </td>
              )}
              {!compact && (
                <td>
                  <Link
                    className="row-open"
                    aria-label={`${t("Order")} ${order.id}`}
                    to={`/orders/${encodeURIComponent(order.id)}`}
                  >
                    <ChevronRight size={17} />
                  </Link>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
