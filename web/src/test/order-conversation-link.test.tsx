import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { OrderConversationLink } from "../components/order-conversation-link";
import { previewOrders } from "../lib/fixtures";

const mock = vi.hoisted(() => {
  const api = { seller: "seller-a", request: vi.fn() };
  return { api, session: { api, preview: false } };
});
vi.mock("../lib/session", () => ({
  useSession: () => ({ session: mock.session }),
}));
vi.mock("../lib/i18n", () => ({
  useLanguage: () => ({ locale: "en", t: (text: string) => text }),
}));

test("only same-customer conversations can be selected and link waits for human confirmation", async () => {
  const fixture = previewOrders.items[0];
  if (!fixture) throw new Error("Expected synthetic order fixture");
  const order = {
    ...fixture,
    id: "order-one",
    customer_id: "customer-one",
  };
  mock.api.request.mockImplementation(async (path: string) =>
    path.startsWith("/conversations")
      ? {
          items: [
            { id: "real-chat", customer_id: "customer-one" },
            { id: "wrong-chat", customer_id: "another-customer" },
          ],
          next_cursor: null,
        }
      : order,
  );
  const linked = vi.fn();
  render(<OrderConversationLink order={order} linked={linked} />);
  expect(
    await screen.findByRole("option", { name: "real-chat" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("option", { name: "wrong-chat" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Link conversation" }));
  expect(mock.api.request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.submit(
    screen.getByRole("button", { name: "Link conversation" }).closest("form")!,
  );
  await waitFor(() => expect(linked).toHaveBeenCalledOnce());
  expect(mock.api.request).toHaveBeenCalledWith(
    "/orders/order-one/link-conversation",
    {
      method: "POST",
      body: {
        expected_version: order.version,
        conversation_id: "real-chat",
        confirmed: true,
      },
    },
  );
});
