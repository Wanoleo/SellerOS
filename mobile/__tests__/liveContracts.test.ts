import { SellerOsApiClient } from "../src/api/client";
import {
  formatOrderStatusLabel,
  formatPaymentStatusShort,
} from "../src/utils/displayLabels";

const response = (status: number, body: unknown) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as Response;
const review = {
  expected_version: 2,
  expected_order_version: 4,
  reference: "SYNTHETIC-UNIQUE",
  amount_paisa: 150000,
  timestamp: "2026-12-03T09:45:00Z",
  sender_last4: null,
  reason: "Checked synthetic receipt fields.",
  confirmed: true as const,
};

test("claims API array is normalized for mobile screens", async () => {
  const claims = [{ id: "claim-1", order_id: "order-1" }];
  const client = new SellerOsApiClient({
    baseUrl: "https://example.test",
    sellerId: "seller-a",
    getAuthToken: async () => "token",
    fetchImpl: async () => response(200, claims),
  });
  expect(await client.listClaims({ limit: 50 })).toEqual({
    items: claims,
    next_cursor: null,
  });
});

test("review retries retain exact body and key after a lost network response", async () => {
  const calls: RequestInit[] = [];
  let attempt = 0;
  const client = new SellerOsApiClient({
    baseUrl: "https://example.test",
    sellerId: "seller-a",
    getAuthToken: async () => "token",
    fetchImpl: async (_url, init) => {
      calls.push(init!);
      if (++attempt === 1) throw new Error("Connection lost");
      return response(201, { id: "reviewed-claim" });
    },
  });
  await expect(client.reviewClaim("claim-a", review)).rejects.toMatchObject({
    code: "network_error",
  });
  await client.reviewClaim("claim-a", review);
  expect(calls[0]?.body).toBe(JSON.stringify(review));
  expect(calls[1]?.body).toBe(calls[0]?.body);
  expect((calls[1]?.headers as Record<string, string>)["Idempotency-Key"]).toBe(
    (calls[0]?.headers as Record<string, string>)["Idempotency-Key"],
  );
});

test("lost successful JSON body retains key until its response is readable", async () => {
  const keys: string[] = [];
  let attempt = 0;
  const client = new SellerOsApiClient({
    baseUrl: "https://example.test",
    sellerId: "seller-a",
    getAuthToken: async () => null,
    fetchImpl: async (_url, init) => {
      keys.push((init?.headers as Record<string, string>)["Idempotency-Key"]!);
      if (++attempt === 1)
        return {
          ok: true,
          status: 201,
          json: async () => {
            throw new Error("truncated");
          },
        } as unknown as Response;
      return response(201, { id: "claim-b" });
    },
  });
  await expect(client.reviewClaim("claim-a", review)).rejects.toThrow(
    "truncated",
  );
  await client.reviewClaim("claim-a", review);
  expect(keys[0]).toBe(keys[1]);
});

test("accepted receipt extraction notifies task tracker; creating a conversation sends only customer ID", async () => {
  const accepted: string[] = [];
  const calls: { url: string; body: unknown }[] = [];
  const client = new SellerOsApiClient({
    baseUrl: "https://example.test",
    sellerId: "seller-a",
    getAuthToken: async () => "token",
    onJobAccepted: (id) => accepted.push(id),
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return response(202, { run_id: "run-1" });
    },
  });
  await client.submitReceipt("order-a", 3, "evidence-a");
  expect(calls[0]).toEqual({
    url: "https://example.test/sellers/seller-a/orders/order-a/receipts",
    body: { expected_version: 3, evidence_id: "evidence-a" },
  });
  expect(accepted).toEqual(["run-1"]);
  await client.createConversation("customer-a");
  expect(calls[1]?.body).toEqual({ customer_id: "customer-a" });
});

test("approval, dispatch and COD labels remain distinct", () => {
  expect(formatOrderStatusLabel("READY_FOR_APPROVAL")).toBe(
    "Awaiting seller approval",
  );
  expect(formatOrderStatusLabel("APPROVED")).toBe("Approved for dispatch");
  expect(formatOrderStatusLabel("DISPATCHED")).toBe("Dispatched");
  expect(formatOrderStatusLabel("DELIVERED")).toBe("Delivered");
  expect(formatPaymentStatusShort("NOT_REQUIRED")).toBe("COD");
});

test("merchant import history normalizes the backend array response", async () => {
  const rows = [{ id: "import-a", status: "confirmed", imported_rows: 1 }];
  const client = new SellerOsApiClient({
    baseUrl: "https://example.test",
    sellerId: "seller-a",
    getAuthToken: async () => "token",
    fetchImpl: async () => response(200, rows),
  });
  expect(await client.listStatements({ limit: 30 })).toEqual({
    items: rows,
    next_cursor: null,
  });
});

test("a late accepted response cannot update a departed session", async () => {
  let finish!: (response: Response) => void;
  const accepted = jest.fn();
  const client = new SellerOsApiClient({
    baseUrl: "https://example.test",
    sellerId: "seller-a",
    getAuthToken: async () => "token",
    onJobAccepted: accepted,
    fetchImpl: async () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const pending = client.submitReceipt("order-a", 1, "image-a");
  await Promise.resolve();
  await Promise.resolve();
  client.deactivateCallbacks();
  finish(response(202, { run_id: "old-session-job" }));
  await pending;
  expect(accepted).not.toHaveBeenCalled();
});

test("reading a job status does not submit or retrack a job", async () => {
  const accepted = jest.fn();
  const client = new SellerOsApiClient({
    baseUrl: "https://example.test",
    sellerId: "seller-a",
    getAuthToken: async () => "token",
    onJobAccepted: accepted,
    fetchImpl: async () =>
      response(200, { run_id: "job-a", status: "succeeded" }),
  });
  await client.getJob("job-a");
  expect(accepted).not.toHaveBeenCalled();
});
