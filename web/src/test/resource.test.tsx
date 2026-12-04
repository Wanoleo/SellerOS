import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiClient } from "../lib/api";
import { useResource } from "../lib/resource";

const context = vi.hoisted(() => ({
  session: null as {
    api: ApiClient;
    seller: string;
    uid: string;
    preview: boolean;
  } | null,
}));
vi.mock("../lib/session", () => ({ useSession: () => context }));
const fixture = { name: "Synthetic fixture" };

describe("resource isolation", () => {
  it("does not show prior seller data while the next tenant loads", async () => {
    const first = {
      request: vi.fn().mockResolvedValue({ name: "Seller A" }),
    } as unknown as ApiClient;
    context.session = { api: first, uid: "a", seller: "a", preview: false };
    const { result, rerender } = renderHook(() =>
      useResource("/orders", fixture),
    );
    await waitFor(() => expect(result.current.data?.name).toBe("Seller A"));
    context.session = {
      api: { request: () => new Promise(() => {}) } as unknown as ApiClient,
      uid: "b",
      seller: "b",
      preview: false,
    };
    rerender();
    expect(result.current.data).toBeUndefined();
    expect(result.current.loading).toBe(true);
  });
  it("does not substitute preview data when a connected request fails", async () => {
    context.session = {
      api: {
        request: vi.fn().mockRejectedValue(new Error("Forbidden")),
      } as unknown as ApiClient,
      uid: "a",
      seller: "a",
      preview: false,
    };
    const { result } = renderHook(() => useResource("/orders", fixture));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toBeUndefined();
    expect(result.current.error).toBeInstanceOf(Error);
  });
  it("ignores a late response from an unmounted request path", async () => {
    let resolveOld: (data: { name: string }) => void = () => {};
    const request = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOld = resolve;
          }),
      )
      .mockResolvedValueOnce({ name: "New order" });
    context.session = {
      api: { request } as unknown as ApiClient,
      uid: "a",
      seller: "a",
      preview: false,
    };
    const { result, rerender } = renderHook(
      ({ path }) => useResource(path, fixture),
      { initialProps: { path: "/orders/old" } },
    );
    rerender({ path: "/orders/new" });
    await waitFor(() => expect(result.current.data?.name).toBe("New order"));
    await act(async () => resolveOld({ name: "Old order" }));
    expect(result.current.data?.name).toBe("New order");
  });
});
