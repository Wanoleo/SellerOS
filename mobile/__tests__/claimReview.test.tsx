import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { OwnerClaimReview } from "../src/components/OwnerClaimReview";
import type { OrderView, PaymentClaim } from "../src/api/types";

const mockReview = jest.fn();
jest.mock("../src/state/sessionContext", () => ({
  useSession: () => ({
    sellerId: "seller-a",
    isOffline: false,
    apiClient: { reviewClaim: mockReview },
  }),
}));
const claim: PaymentClaim = {
  id: "claim-a",
  order_id: "order-a",
  reference_digest: "digest",
  amount_paisa: 150000,
  ts: "2026-12-03T09:45:00Z",
  evidence_id: "image-a",
  evidence_sha256: "digest",
  sender_last4: null,
  advisory_hold: true,
  evidence_version: 1,
  version: 2,
  sender_source: "model",
};
const order: OrderView = {
  id: "order-a",
  customer_id: "customer-a",
  items: [],
  total_paisa: 150000,
  version: 4,
  evidence_version: 1,
  payment_mode: "PREPAID",
  payment_status: "UNVERIFIED",
  status: "HELD",
};

beforeEach(() => mockReview.mockReset());

test("requires explicit confirmation and retries an ambiguous review with the original fields", async () => {
  mockReview
    .mockRejectedValueOnce(new Error("Network response lost"))
    .mockResolvedValueOnce({ id: "reviewed-a" });
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const ui = await render(
    <QueryClientProvider client={cache}>
      <OwnerClaimReview claim={claim} order={order} />
    </QueryClientProvider>,
  );
  await fireEvent.press(ui.getByText("Record reviewed claim"));
  expect(mockReview).not.toHaveBeenCalled();
  await fireEvent.changeText(
    ui.getByLabelText("Transaction reference"),
    "SYNTHETIC-A",
  );
  await fireEvent.changeText(
    ui.getByLabelText("Review reason"),
    "Checked original receipt.",
  );
  await fireEvent.press(ui.getByRole("checkbox"));
  await fireEvent.press(ui.getByText("Record reviewed claim"));
  await waitFor(() => expect(ui.getByText("Retry same review")).toBeTruthy());
  expect(ui.getByLabelText("Transaction reference").props.editable).toBe(false);
  await fireEvent.press(ui.getByText("Retry same review"));
  await waitFor(() => expect(mockReview).toHaveBeenCalledTimes(2));
  expect(mockReview.mock.calls[1]).toEqual(mockReview.mock.calls[0]);
  expect(mockReview.mock.calls[0]?.[1]).toEqual({
    expected_version: 2,
    expected_order_version: 4,
    reference: "SYNTHETIC-A",
    amount_paisa: 150000,
    timestamp: "2026-12-03T09:45:00Z",
    sender_last4: null,
    reason: "Checked original receipt.",
    confirmed: true,
  });
});
