import type { Metrics, OrderView } from "./contracts";

export type SalesPoint = { date: string; paisa: number; orders?: number };
export function pktDay(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function dayRange(lastDay: string, count: number): string[] {
  if (![7, 14].includes(count)) throw new Error("Unsupported chart range");
  const end = new Date(`${lastDay}T12:00:00Z`).getTime();
  return Array.from({ length: count }, (_, index) =>
    new Date(end - (count - index - 1) * 86_400_000).toISOString().slice(0, 10),
  );
}
export function previewSales(
  days: string[],
  orders: OrderView[],
): SalesPoint[] {
  return days.map((date) => ({
    date,
    orders: orders.filter(
      (order) =>
        order.confirmed_at && pktDay(new Date(order.confirmed_at)) === date,
    ).length,
    paisa: orders
      .filter(
        (order) =>
          ["DISPATCHED", "DELIVERED"].includes(order.status) &&
          order.confirmed_at &&
          pktDay(new Date(order.confirmed_at)) === date,
      )
      .reduce((sum, order) => sum + order.total_paisa, 0),
  }));
}
export function stageSegments(metrics: Metrics) {
  const count = (...states: string[]) =>
    states.reduce(
      (sum, state) => sum + (metrics.counts_by_status[state] ?? 0),
      0,
    );
  return [
    {
      label: "Fulfilled",
      count: count("DISPATCHED", "DELIVERED"),
      color: "#8060a7",
    },
    {
      label: "Ready for dispatch",
      count: count("READY_FOR_APPROVAL", "APPROVED"),
      color: "#f3a5b8",
    },
    {
      label: "In progress",
      count: count("DRAFT", "CONFIRMED"),
      color: "#73b5c0",
    },
    { label: "On hold", count: count("HELD"), color: "#f0b65a" },
    { label: "Closed", count: count("CANCELLED", "EXPIRED"), color: "#a7b1c6" },
  ];
}
