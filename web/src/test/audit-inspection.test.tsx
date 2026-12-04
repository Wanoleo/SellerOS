import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { Activity } from "../pages/workspace";

const mock = vi.hoisted(() => {
  const api = { request: vi.fn(), seller: "seller-a" };
  return { ...api, session: { api, preview: false } };
});
vi.mock("../lib/session", () => ({
  useSession: () => ({ session: mock.session }),
}));
vi.mock("../lib/i18n", () => ({
  useLanguage: () => ({ locale: "en", t: (text: string) => text }),
}));
vi.mock("../components/live-activity", () => ({ LiveActivity: () => null }));

beforeEach(() => {
  mock.request.mockReset();
  mock.request.mockResolvedValue({
    items: [
      {
        id: "event-one",
        actor_id: "owner-one",
        action: "product.created",
        target_id: "product-one",
        created_at: "2026-12-04T09:00:00Z",
        input_hash: "a".repeat(64),
        before_hash: "b".repeat(64),
        after_hash: "c".repeat(64),
      },
    ],
    next_cursor: null,
  });
});

test("audit inspector has labeled server-wide actor and target filters and private input fingerprints", async () => {
  render(<Activity />);
  await screen.findAllByText("product.created");
  fireEvent.change(screen.getByLabelText("Actor ID (optional)"), {
    target: { value: "owner-one" },
  });
  fireEvent.change(screen.getByLabelText("Target ID (optional)"), {
    target: { value: "product-one" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Apply history filter" }));
  await waitFor(() =>
    expect(mock.request).toHaveBeenCalledWith(
      "/audit?limit=20&actor_id=owner-one&target_id=product-one",
      expect.anything(),
    ),
  );
  fireEvent.click(screen.getByText("Audit details"));
  expect(screen.getByText("a".repeat(64))).toBeInTheDocument();
  expect(screen.getByText("Recorded output")).toBeInTheDocument();
  expect(screen.getByText(/Inputs are redacted/)).toBeInTheDocument();
});
