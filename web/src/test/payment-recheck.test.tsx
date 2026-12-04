import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentRecheck } from "../components/payment-recheck";
import { previewOrders } from "../lib/fixtures";

const mock = vi.hoisted(() => ({
  request: vi.fn(),
  trackJob: vi.fn(),
  session: { preview: false, api: { request: vi.fn() } },
}));
vi.mock("../lib/session", () => ({
  useSession: () => ({ session: mock.session, trackJob: mock.trackJob }),
}));
vi.mock("../lib/online", () => ({ useOnline: () => true }));
vi.mock("../components/job-status", () => ({
  JobStatus: ({ id }: { id: string }) => <p>Task {id}</p>,
}));

const order = previewOrders.items[0]!;
const claim = {
  id: "claim-one",
  order_id: order.id,
  evidence_version: order.evidence_version,
  version: 2,
  amount_paisa: 150000,
  ts: "2026-12-03T14:45:00+05:00",
};

beforeEach(() => {
  mock.request.mockReset();
  mock.trackJob.mockReset();
  mock.session.preview = false;
  mock.session.api.request = mock.request;
});

describe("persistent payment recheck", () => {
  it("rechecks an existing AI claim using the latest version after navigation", async () => {
    let reads = 0;
    mock.request.mockImplementation(async (path: string) => {
      if (path.endsWith("/findings")) return [];
      if (path.endsWith("/reinvestigate")) return { run_id: "run-one" };
      return { ...claim, version: ++reads === 1 ? 2 : 5 };
    });
    render(<PaymentRecheck order={order} claimId="claim-one" />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Recheck payment" }),
    );
    await screen.findByText("Task run-one");
    expect(mock.request).toHaveBeenCalledWith(
      "/claims/claim-one/reinvestigate",
      { method: "POST", body: { expected_version: 5 } },
    );
    expect(mock.trackJob).toHaveBeenCalledWith("run-one");
  });

  it("hides a graph-linked claim belonging to another order", async () => {
    mock.request.mockResolvedValue({ ...claim, order_id: "other-order" });
    render(<PaymentRecheck order={order} claimId="claim-one" />);
    await waitFor(() =>
      expect(
        screen.queryByText("Check payment against merchant records"),
      ).not.toBeInTheDocument(),
    );
    expect(mock.request).toHaveBeenCalledTimes(1);
  });

  it("blocks a claim whose evidence changed during the action", async () => {
    let reads = 0;
    mock.request.mockImplementation(async (path: string) => {
      if (path.endsWith("/findings")) return [];
      return {
        ...claim,
        evidence_version: order.evidence_version + (++reads === 1 ? 0 : 1),
      };
    });
    render(<PaymentRecheck order={order} claimId="claim-one" />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Recheck payment" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Payment evidence changed",
    );
    expect(
      mock.request.mock.calls.every(
        ([path]) => !String(path).endsWith("/reinvestigate"),
      ),
    ).toBe(true);
    expect(mock.trackJob).not.toHaveBeenCalled();
  });

  it("does not call the backend in preview mode", async () => {
    mock.session.preview = true;
    render(<PaymentRecheck order={order} claimId="claim-one" />);
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Recheck payment" }),
      ).not.toBeInTheDocument(),
    );
    expect(mock.request).not.toHaveBeenCalled();
  });

  it("shows the server's explanation and preserves an extraction review hold", async () => {
    mock.request.mockImplementation(async (path: string) =>
      path.endsWith("/findings")
        ? [
            {
              id: "finding",
              claim_id: claim.id,
              order_id: order.id,
              evidence_version: order.evidence_version,
              ts: claim.ts,
              explanations: ["No matching merchant record was found."],
            },
          ]
        : { ...claim, advisory_hold: true },
    );
    render(<PaymentRecheck order={order} claimId="claim-one" />);
    expect(
      await screen.findByText("No matching merchant record was found."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Matching records alone cannot clear this hold/),
    ).toBeInTheDocument();
  });
});
