import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClaimReview } from "../components/claim-review";
import { ApiError } from "../lib/api";
import type { PaymentClaim } from "../lib/contracts";
import { previewOrders } from "../lib/fixtures";

const mock = vi.hoisted(() => ({
  session: { preview: false, api: { request: vi.fn() } },
}));
vi.mock("../lib/session", () => ({
  useSession: () => ({ session: mock.session }),
}));
vi.mock("../lib/online", () => ({ useOnline: () => true }));
const order = previewOrders.items[0]!;
const claim: PaymentClaim = {
  id: "flagged",
  order_id: order.id,
  reference_digest: "a".repeat(64),
  amount_paisa: 150000,
  ts: "2026-12-03T09:45:00Z",
  evidence_id: "receipt",
  evidence_sha256: "b".repeat(64),
  sender_last4: "1234",
  advisory_hold: true,
  evidence_version: order.evidence_version,
  version: 3,
  sender_source: "model",
};

function fill() {
  fireEvent.click(
    screen.getByText("Owner review: confirm or correct receipt fields"),
  );
  fireEvent.change(screen.getByLabelText("Reviewed transaction reference"), {
    target: { value: "SYNTHETIC-REVIEW" },
  });
  fireEvent.change(screen.getByLabelText("Review reason"), {
    target: { value: "Compared with merchant CSV" },
  });
}
beforeEach(() => {
  mock.session.preview = false;
  mock.session.api.request.mockReset();
});

describe("owner receipt review", () => {
  it("records explicit attestation with both versions and no client-supplied status or hold", async () => {
    mock.session.api.request.mockResolvedValue({ ...claim, id: "reviewed" });
    const refreshed = vi.fn();
    render(<ClaimReview order={order} claim={claim} onReviewed={refreshed} />);
    fill();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", { name: "Record reviewed claim" }),
    );
    await waitFor(() => expect(refreshed).toHaveBeenCalledOnce());
    expect(mock.session.api.request).toHaveBeenCalledWith(
      "/claims/flagged/review",
      {
        method: "POST",
        body: {
          expected_version: 3,
          expected_order_version: order.version,
          reference: "SYNTHETIC-REVIEW",
          amount_paisa: 150000,
          timestamp: claim.ts,
          sender_last4: "1234",
          reason: "Compared with merchant CSV",
          confirmed: true,
        },
      },
    );
  });
  it("locks uncertain submissions and retries the exact review", async () => {
    mock.session.api.request
      .mockRejectedValueOnce(
        new ApiError(0, "network_error", "No confirmed response"),
      )
      .mockResolvedValueOnce({ id: "reviewed" });
    render(<ClaimReview order={order} claim={claim} onReviewed={vi.fn()} />);
    fill();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", { name: "Record reviewed claim" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Retry exact review" }),
    );
    await waitFor(() =>
      expect(mock.session.api.request).toHaveBeenCalledTimes(2),
    );
    expect(mock.session.api.request.mock.calls[0]).toEqual(
      mock.session.api.request.mock.calls[1],
    );
  });
  it("requires the confirmation even for direct form submission", async () => {
    const view = render(
      <ClaimReview order={order} claim={claim} onReviewed={vi.fn()} />,
    );
    fill();
    fireEvent.submit(view.container.querySelector("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Confirm that you checked",
    );
    expect(mock.session.api.request).not.toHaveBeenCalled();
  });
  it("disables review in preview mode", () => {
    mock.session.preview = true;
    render(<ClaimReview order={order} claim={claim} onReviewed={vi.fn()} />);
    expect(
      screen.getByRole("button", {
        name: "Record reviewed claim",
        hidden: true,
      }),
    ).toBeDisabled();
  });
});
