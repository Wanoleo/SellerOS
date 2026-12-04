import { describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError } from "../lib/api";
import { money, toPaisa } from "../lib/money";

describe("integer money", () => {
  it("formats integer paisa without float arithmetic", () => {
    expect(money(1234567)).toBe("Rs 12,345.67");
    expect(money(100)).toBe("Rs 1");
    expect(money(-1)).toBe("−Rs 0.01");
  });
  it("preserves decimal input exactly", () => {
    expect(toPaisa("0.29")).toBe(29);
    expect(toPaisa("5000.01")).toBe(500001);
    expect(toPaisa("90071992547409.91")).toBe(Number.MAX_SAFE_INTEGER);
  });
  it.each(["1e3", "-1", "0.001", "NaN", "", "1,000", "90071992547409.92"])(
    "rejects unsafe input %s",
    (value) => {
      expect(() => toPaisa(value)).toThrow();
    },
  );
  it("rejects noninteger display amounts", () =>
    expect(() => money(0.1)).toThrow());
});

describe("tenant API client", () => {
  it("uses header bearer tokens and encodes the tenant", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetcher);
    await new ApiClient(
      "http://localhost:8000",
      "seller/a",
      async () => "private-token",
    ).request("/orders");
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      "http://localhost:8000/sellers/seller%2Fa/orders",
    );
    expect(fetcher.mock.calls[0]?.[1].headers.Authorization).toBe(
      "Bearer private-token",
    );
    expect(fetcher.mock.calls[0]?.[0]).not.toContain("private-token");
    vi.unstubAllGlobals();
  });
  it("retains the same write key after an ambiguous network failure", async () => {
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(new Response("{}"));
    vi.stubGlobal("fetch", fetcher);
    const client = new ApiClient(
      "http://localhost:8000",
      "seller",
      async () => "token",
    );
    const options = { method: "POST", body: { expected_version: 3 } };
    await expect(
      client.request("/orders/order/approve-dispatch", options),
    ).rejects.toBeInstanceOf(ApiError);
    await client.request("/orders/order/approve-dispatch", options);
    expect(fetcher.mock.calls[0]?.[1].headers["Idempotency-Key"]).toBe(
      fetcher.mock.calls[1]?.[1].headers["Idempotency-Key"],
    );
    vi.unstubAllGlobals();
  });
  it("reports 409 without retrying or changing financial state", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "version_conflict",
          message: "Refresh",
          request_id: "req-1",
        }),
        { status: 409 },
      ),
    );
    vi.stubGlobal("fetch", fetcher);
    await expect(
      new ApiClient("http://localhost:8000", "s", async () => "t").request(
        "/orders/o/dispatch",
        { method: "POST", body: { expected_version: 1 } },
      ),
    ).rejects.toMatchObject({ status: 409, requestId: "req-1" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
