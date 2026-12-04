import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  SalesHistoryChart,
  SalesHistoryProvider,
} from "../components/reference-charts";
import { previewMetrics } from "../lib/fixtures";
import type { ApiClient } from "../lib/api";

const context = vi.hoisted(() => ({
  session: null as {
    api: ApiClient;
    seller: string;
    uid: string;
    preview: boolean;
  } | null,
}));
vi.mock("../lib/session", () => ({ useSession: () => context }));
describe("connected chart provenance", () => {
  it("shares daily summaries between charts and synchronizes their range", async () => {
    const request = vi
      .fn()
      .mockResolvedValue({ ...previewMetrics, order_count: 3 });
    context.session = {
      api: { request } as unknown as ApiClient,
      seller: "seller-shared",
      uid: "shared",
      preview: false,
    };
    render(
      <SalesHistoryProvider>
        <SalesHistoryChart variant="bar" />
        <SalesHistoryChart />
      </SalesHistoryProvider>,
    );
    await screen.findByRole("img", {
      name: "Recorded order volume, last 7 days",
    });
    expect(request).toHaveBeenCalledTimes(7);
    fireEvent.click(screen.getAllByRole("button", { name: "14 days" })[0]!);
    await screen.findByRole("img", {
      name: "Recorded order volume, last 14 days",
    });
    expect(request).toHaveBeenCalledTimes(21);
    expect(
      screen
        .getAllByRole("button", { name: "14 days" })
        .every((button) => button.getAttribute("aria-pressed") === "true"),
    ).toBe(true);
  });
  it("loads actual dated daily summaries and displays returned paisa", async () => {
    const request = vi
      .fn()
      .mockResolvedValue({ ...previewMetrics, fulfilled_revenue_paisa: 12345 });
    context.session = {
      api: { request } as unknown as ApiClient,
      seller: "seller-a",
      uid: "a",
      preview: false,
    };
    render(<SalesHistoryChart />);
    expect(
      await screen.findByText("Rs 123.45", { exact: true }),
    ).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(7);
    for (const [path] of request.mock.calls)
      expect(path).toMatch(/^\/summary\/daily\?day=\d{4}-\d{2}-\d{2}$/);
    expect(screen.queryByText(/Synthetic data/)).not.toBeInTheDocument();
  });
  it("shows connected failures without drawing a fictional preview series", async () => {
    const request = vi
      .fn()
      .mockRejectedValue(new Error("Daily report unavailable"));
    context.session = {
      api: { request } as unknown as ApiClient,
      seller: "seller-b",
      uid: "b",
      preview: false,
    };
    render(<SalesHistoryChart />);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Daily report unavailable",
      ),
    );
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Rs 5,000", { exact: true }),
    ).not.toBeInTheDocument();
  });
});
