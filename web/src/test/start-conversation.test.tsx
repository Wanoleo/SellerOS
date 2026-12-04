import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StartConversation } from "../components/start-conversation";
import { ApiError } from "../lib/api";

const mock = vi.hoisted(() => ({
  session: { preview: false, api: { request: vi.fn() } },
}));
vi.mock("../lib/session", () => ({
  useSession: () => ({ session: mock.session }),
}));
vi.mock("../lib/online", () => ({ useOnline: () => true }));
beforeEach(() => {
  mock.session.api.request.mockReset();
  mock.session.preview = false;
});
function show(onCreated = vi.fn()) {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<StartConversation onCreated={onCreated} />} />
        <Route path="/conversations/:id" element={<p>Conversation opened</p>} />
      </Routes>
    </MemoryRouter>,
  );
}
describe("simulated conversation creation", () => {
  it("selects an existing seller customer and opens the returned conversation", async () => {
    mock.session.api.request.mockImplementation(async (path: string) =>
      path.startsWith("/customers")
        ? [{ id: "customer-one", name: "Synthetic customer" }]
        : { id: "conversation-one" },
    );
    const created = vi.fn();
    show(created);
    fireEvent.click(
      screen.getByText("Start a simulated customer conversation"),
    );
    await screen.findByRole("option", { name: "Synthetic customer" });
    fireEvent.change(screen.getByLabelText("Simulated customer"), {
      target: { value: "customer-one" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Start simulated conversation" }),
    );
    await screen.findByText("Conversation opened");
    expect(created).toHaveBeenCalledOnce();
    expect(mock.session.api.request).toHaveBeenCalledWith("/conversations", {
      method: "POST",
      body: { customer_id: "customer-one" },
    });
  });
  it("keeps an uncertain creation bound to the original customer", async () => {
    let posts = 0;
    mock.session.api.request.mockImplementation(async (path: string) => {
      if (path.startsWith("/customers"))
        return [{ id: "customer-one", name: "Synthetic customer" }];
      if (++posts === 1) throw new ApiError(0, "network_error", "Uncertain");
      return { id: "conversation-one" };
    });
    show();
    fireEvent.click(
      screen.getByText("Start a simulated customer conversation"),
    );
    await screen.findByRole("option", { name: "Synthetic customer" });
    fireEvent.change(screen.getByLabelText("Simulated customer"), {
      target: { value: "customer-one" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Start simulated conversation" }),
    );
    const retry = await screen.findByRole("button", {
      name: "Retry exact conversation",
    });
    expect(screen.getByLabelText("Simulated customer")).toBeDisabled();
    fireEvent.click(retry);
    await waitFor(() => expect(posts).toBe(2));
    const calls = mock.session.api.request.mock.calls.filter(
      ([path]) => path === "/conversations",
    );
    expect(calls[0]).toEqual(calls[1]);
  });
});
