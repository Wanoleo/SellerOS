import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { OrderConversationLink } from "../src/components/OrderConversationLink";
import { I18nProvider } from "../src/i18n/context";
import type { OrderView } from "../src/api/types";

const mockApi = {
  listConversations: jest.fn(async () => ({
    items: [
      { id: "real-chat", customer_id: "customer" },
      { id: "wrong-chat", customer_id: "other" },
    ],
    next_cursor: null,
  })),
  linkOrderConversation: jest.fn(async () => ({})),
};
jest.mock("../src/state/sessionContext", () => ({
  useSession: () => ({
    apiClient: mockApi,
    sellerId: "seller",
    mode: "api",
    isOffline: false,
  }),
}));

it("requires selecting a same-customer conversation and an explicit human checkbox", async () => {
  const order: OrderView = {
    id: "order",
    customer_id: "customer",
    items: [],
    payment_mode: "PREPAID",
    payment_status: "AWAITING",
    status: "CONFIRMED",
    version: 3,
    evidence_version: 0,
    total_paisa: 100,
  };
  const linked = jest.fn();
  const ui = await render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false, gcTime: Infinity },
            mutations: { gcTime: Infinity },
          },
        })
      }
    >
      <I18nProvider>
        <OrderConversationLink order={order} linked={linked} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(ui.getByText("real-chat")).toBeTruthy());
  expect(ui.queryByText("wrong-chat")).toBeNull();
  await fireEvent.press(ui.getByText("real-chat"));
  await fireEvent.press(ui.getByText("Link conversation"));
  expect(mockApi.linkOrderConversation).not.toHaveBeenCalled();
  await fireEvent.press(ui.getByRole("checkbox"));
  await fireEvent.press(ui.getByText("Link conversation"));
  await waitFor(() => expect(linked).toHaveBeenCalledTimes(1));
  expect(mockApi.linkOrderConversation).toHaveBeenCalledWith(
    "order",
    3,
    "real-chat",
  );
});
