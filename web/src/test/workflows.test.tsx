import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { NewOrder } from "../pages/new-order";
import { Statements } from "../pages/statements";
import { Inventory } from "../pages/inventory";
import { ApiError } from "../lib/api";
import { previewOrders, previewProducts } from "../lib/fixtures";
import { ReceiptIntake } from "../components/receipt-intake";
import { ClaimIntake } from "../components/claim-intake";

const mock = vi.hoisted(() => ({ request: vi.fn() }));
const session = {
  api: { request: mock.request },
  preview: false,
  seller: "seller-a",
  uid: "owner",
};
vi.mock("../lib/session", () => ({
  useSession: () => ({ session, jobs: [], trackJob: vi.fn() }),
}));

describe("human-confirmed workflows", () => {
  it("locks an ambiguous claim and retries the exact fields", async () => {
    const bodies: unknown[] = [];
    mock.request.mockImplementation(async (_path, options) => {
      bodies.push(options.body);
      if (bodies.length === 1)
        throw new ApiError(0, "network_error", "No confirmed response");
      return { id: "claim-one", version: 1 };
    });
    render(
      <ClaimIntake
        order={previewOrders.items[0]!}
        evidenceId="evidence-one"
        onRecorded={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("Enter receipt fields manually"));
    fireEvent.change(screen.getByLabelText("Transaction reference"), {
      target: { value: "SYNTHETIC" },
    });
    fireEvent.change(screen.getByLabelText("Claimed amount (Rs)"), {
      target: { value: "1500" },
    });
    fireEvent.change(screen.getByLabelText("Payment timestamp with timezone"), {
      target: { value: "2026-12-03T09:00:00+05:00" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", { name: "Record payment claim" }),
    );
    const retry = await screen.findByRole("button", {
      name: "Retry exact payment claim",
    });
    expect(screen.getByLabelText("Transaction reference")).toBeDisabled();
    fireEvent.click(retry);
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[1]).toMatchObject({
      reference: "SYNTHETIC",
      amount_paisa: 150000,
    });
  });
  it("refreshes the order after recording a manual receipt claim", async () => {
    const attached = vi.fn();
    mock.request.mockImplementation(async (path) => {
      if (path === "/evidence") return { id: "evidence-one" };
      if (path.endsWith("/claims")) return { id: "claim-one", version: 1 };
      throw new Error("Unexpected request");
    });
    render(
      <ReceiptIntake order={previewOrders.items[0]!} onAttached={attached} />,
    );
    fireEvent.change(screen.getByLabelText("Choose receipt image"), {
      target: {
        files: [new File(["synthetic"], "receipt.png", { type: "image/png" })],
      },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Upload private receipt" }),
    );
    await screen.findByText("Enter receipt fields manually");
    expect(screen.getByLabelText("Choose receipt image")).toBeDisabled();
    fireEvent.click(screen.getByText("Enter receipt fields manually"));
    fireEvent.change(screen.getByLabelText("Transaction reference"), {
      target: { value: "SYNTHETIC" },
    });
    fireEvent.change(screen.getByLabelText("Claimed amount (Rs)"), {
      target: { value: "1500" },
    });
    fireEvent.change(screen.getByLabelText("Payment timestamp with timezone"), {
      target: { value: "2026-12-03T09:00:00+05:00" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", { name: "Record payment claim" }),
    );
    await waitFor(() => expect(attached).toHaveBeenCalledWith("claim"));
  });
  it("preserves the product payload when retrying with a disabled fieldset", async () => {
    const bodies: unknown[] = [];
    mock.request.mockImplementation(async (path, options) => {
      if (path.startsWith("/products?")) return previewProducts;
      if (path === "/products") {
        bodies.push(options.body);
        if (bodies.length === 1)
          throw new ApiError(0, "network_error", "No response");
        return previewProducts.items[0];
      }
      throw new Error("Unexpected request");
    });
    render(<Inventory />);
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Synthetic exact retry" },
    });
    fireEvent.change(screen.getByLabelText("Selling price (Rs)"), {
      target: { value: "129.99" },
    });
    fireEvent.change(screen.getByLabelText("Floor price (Rs)"), {
      target: { value: "100" },
    });
    fireEvent.change(screen.getByLabelText("Stock"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await screen.findByRole("button", { name: "Retry exact product request" });
    expect(screen.getByLabelText("Name")).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Retry exact product request" }),
    );
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[0]).toEqual(bodies[1]);
    expect(bodies[1]).toMatchObject({
      name: "Synthetic exact retry",
      price_paisa: 12999,
      stock: 3,
    });
  });
  it("retries the identical order payload even while inputs are locked", async () => {
    const bodies: unknown[] = [];
    mock.request.mockImplementation(async (path, options) => {
      if (path.startsWith("/products")) return previewProducts;
      if (path === "/orders") {
        bodies.push(options.body);
        if (bodies.length === 1)
          throw new ApiError(0, "network_error", "No confirmed response");
        return { id: "new-order" };
      }
      throw new Error("Unexpected request");
    });
    render(
      <MemoryRouter initialEntries={["/orders/new"]}>
        <Routes>
          <Route path="/orders/new" element={<NewOrder />} />
          <Route path="/orders/:id" element={<h1>Server-created order</h1>} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByRole("option", { name: /Signature chocolate box/ });
    fireEvent.change(screen.getByLabelText("Customer ID"), {
      target: { value: "customer-one" },
    });
    fireEvent.change(screen.getByLabelText("Product 1"), {
      target: { value: "chocolate-box" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm order and reserve stock" }),
    );
    await screen.findByRole("button", { name: "Retry exact order request" });
    expect(screen.getByLabelText("Customer ID")).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Retry exact order request" }),
    );
    await screen.findByRole("heading", { name: "Server-created order" });
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toEqual(bodies[1]);
    expect(bodies[1]).toMatchObject({
      customer_id: "customer-one",
      confirmed: true,
      payment_mode: "PREPAID",
    });
    expect(bodies[1]).not.toHaveProperty("total_paisa");
  });
  it("previews the CSV locally and requires explicit confirmation before importing", async () => {
    const imports: unknown[] = [];
    mock.request.mockImplementation(async (path, options) => {
      if (path.startsWith("/statements?")) return [];
      if (path === "/statements/import") {
        imports.push(options.body);
        return {
          id: "import-1",
          imported_rows: 1,
          duplicate_rows: 0,
          row_errors: [],
          row_count: 1,
          source: "csv",
          status: "confirmed",
          version: 1,
        };
      }
      throw new Error("Unexpected request");
    });
    render(
      <MemoryRouter>
        <Statements />
      </MemoryRouter>,
    );
    const csv = "reference,amount,timestamp\nTX1,100.00,2026-12-02T09:00:00Z";
    const file = new File([csv], "synthetic.csv", { type: "text/csv" });
    Object.defineProperty(file, "arrayBuffer", {
      value: async () => new TextEncoder().encode(csv).buffer,
    });
    fireEvent.change(screen.getByLabelText("Choose UTF-8 CSV"), {
      target: { files: [file] },
    });
    const confirm = await screen.findByRole("button", {
      name: "Confirm merchant import",
    });
    expect(confirm).toBeDisabled();
    expect(imports).toHaveLength(0);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(imports).toEqual([{ source: "csv", csv_text: csv }]),
    );
    expect(await screen.findByText("Server import result")).toBeInTheDocument();
  });
});
