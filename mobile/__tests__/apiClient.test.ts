import { ApiError, SellerOsApiClient } from "../src/api/client";

function makeResponse(
  status: number,
  body: unknown,
  headers?: Record<string, string>,
): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (k: string) => headers?.[k.toLowerCase()] ?? "application/json",
    },
    json: async () => body,
    arrayBuffer: async () => new TextEncoder().encode(text).buffer,
  } as unknown as Response;
}

describe("SellerOsApiClient security, idempotency, and 409/401 handling", () => {
  it("keeps voice bytes binary and retries the exact upload key before creating a message", async () => {
    const calls: RequestInit[] = [];
    const bytes = new Uint8Array([82, 73, 70, 70]).buffer;
    const client = new SellerOsApiClient({
      baseUrl: "http://10.0.2.2:8000",
      sellerId: "seller",
      getAuthToken: async () => "synthetic-token",
      fetchImpl: async (_url, init) => {
        calls.push(init ?? {});
        return calls.length === 1
          ? makeResponse(503, { code: "unavailable" })
          : makeResponse(201, { id: "voice-id", status: "ready" });
      },
    });
    await expect(
      client.uploadVoice("conversation", bytes, "same-clip"),
    ).rejects.toBeInstanceOf(ApiError);
    await client.uploadVoice("conversation", bytes, "same-clip");
    expect(calls[0]?.body).toBe(bytes);
    expect((calls[0]?.headers as Record<string, string>)["Content-Type"]).toBe(
      "audio/wav",
    );
    expect(
      (calls[0]?.headers as Record<string, string>)["Idempotency-Key"],
    ).toBe((calls[1]?.headers as Record<string, string>)["Idempotency-Key"]);
  });
  it("sends Firebase bearer token in Authorization header and scopes path to seller_id", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchMock: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} });
      return makeResponse(200, { items: [], next_cursor: null });
    };

    const client = new SellerOsApiClient({
      baseUrl: "http://10.0.2.2:8000",
      sellerId: "demo-bakery",
      getAuthToken: async () => "test-id-token",
      fetchImpl: fetchMock,
    });

    await client.listOrders({ limit: 10 });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(
      "http://10.0.2.2:8000/sellers/demo-bakery/orders?limit=10",
    );
    expect(calls[0]?.url).not.toContain("test-id-token");
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-id-token");
  });

  it("reuses the exact same Idempotency-Key across ambiguous 503/network retries", async () => {
    const keys: string[] = [];
    let attempt = 0;
    const fetchMock: typeof fetch = async (_input, init) => {
      const headers = init?.headers as Record<string, string>;
      keys.push(headers["Idempotency-Key"] ?? "");
      attempt += 1;
      if (attempt === 1) {
        return makeResponse(503, {
          code: "unavailable",
          message: "Temporary error",
          request_id: "req-1",
        });
      }
      return makeResponse(200, {
        id: "app-1",
        order_id: "ORD-1",
        approver_uid: "demo-owner",
        evidence_version: 2,
        order_version: 3,
        created_at: "2026-12-02T05:00:00Z",
      });
    };

    const client = new SellerOsApiClient({
      baseUrl: "http://10.0.2.2:8000",
      sellerId: "demo-bakery",
      getAuthToken: async () => "tok",
      fetchImpl: fetchMock,
    });

    await expect(client.approveDispatch("ORD-1", 3)).rejects.toBeInstanceOf(
      ApiError,
    );
    const res = await client.approveDispatch("ORD-1", 3);
    expect(res.id).toBe("app-1");
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[0]).toBe(keys[1]);
  });

  it("surfaces 409 conflict with requestId and clears key so stale financial actions are not silently retried", async () => {
    const keys: string[] = [];
    const fetchMock: typeof fetch = async (_input, init) => {
      const headers = init?.headers as Record<string, string>;
      keys.push(headers["Idempotency-Key"] ?? "");
      return makeResponse(409, {
        code: "version_conflict",
        message: "Order version mismatch",
        request_id: "req-409-xyz",
        details: {},
      });
    };

    const client = new SellerOsApiClient({
      baseUrl: "http://10.0.2.2:8000",
      sellerId: "demo-bakery",
      getAuthToken: async () => "tok",
      fetchImpl: fetchMock,
    });

    try {
      await client.dispatchOrder("ORD-1", 3);
      throw new Error("Expected 409 ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBe(409);
      expect(apiErr.isConflict).toBe(true);
      expect(apiErr.requestId).toBe("req-409-xyz");
    }

    // Subsequent call after refresh uses a new key
    await expect(client.dispatchOrder("ORD-1", 3)).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(keys[0]).not.toBe(keys[1]);
  });

  it("invokes onUnauthorized on 401 response", async () => {
    const onUnauthorized = jest.fn();
    const fetchMock: typeof fetch = async () =>
      makeResponse(401, {
        code: "unauthorized",
        message: "Revoked token",
        request_id: "req-401",
      });

    const client = new SellerOsApiClient({
      baseUrl: "http://10.0.2.2:8000",
      sellerId: "demo-bakery",
      getAuthToken: async () => "expired-tok",
      onUnauthorized,
      fetchImpl: fetchMock,
    });

    await expect(client.getMetrics()).rejects.toMatchObject({
      status: 401,
      isUnauthorized: true,
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
