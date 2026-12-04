import { describe, expect, it } from "vitest";
import {
  dayRange,
  pktDay,
  previewSales,
  stageSegments,
} from "../lib/analytics";
import { previewMetrics, previewOrders } from "../lib/fixtures";
describe("dashboard chart data", () => {
  it("uses Pakistan calendar boundaries instead of the browser timezone", () => {
    expect(pktDay(new Date("2026-12-01T20:00:00Z"))).toBe("2026-12-02");
    expect(dayRange("2026-12-02", 7)).toEqual([
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });
  it("groups stage counts without inventing payment verification counts", () => {
    const segments = stageSegments(previewMetrics);
    expect(segments.reduce((sum, segment) => sum + segment.count, 0)).toBe(
      previewMetrics.order_count,
    );
    expect(
      segments.find((segment) => segment.label === "Fulfilled")?.count,
    ).toBe(3);
  });
  it("preview revenue matches the existing fulfilled orders and excludes held claims", () => {
    const days = [
      ...new Set(
        previewOrders.items.flatMap((order) =>
          order.confirmed_at ? [pktDay(new Date(order.confirmed_at))] : [],
        ),
      ),
    ];
    expect(
      previewSales(days, previewOrders.items).reduce(
        (sum, point) => sum + point.paisa,
        0,
      ),
    ).toBe(previewMetrics.fulfilled_revenue_paisa);
  });
});
