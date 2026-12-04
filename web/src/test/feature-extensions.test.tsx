import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClient } from "../lib/api";
import { parseAuditFrame } from "../lib/activity-stream";
import { EvidenceMap } from "../components/evidence-map";
import type { GraphView } from "../lib/contracts";
afterEach(() => vi.unstubAllGlobals());

describe("bounded authenticated activity events", () => {
  const event = {
    id: "event",
    actor_id: "owner",
    action: "job.started",
    target_id: "job",
    created_at: "2026-12-04T00:00:00Z",
    sequence: 7,
  };
  it("accepts audit events with matching cursors and ignores heartbeats", () => {
    expect(parseAuditFrame(": heartbeat")).toBeNull();
    expect(
      parseAuditFrame(`id: 7\nevent: audit\ndata: ${JSON.stringify(event)}`)
        ?.action,
    ).toBe("job.started");
  });
  it("rejects mismatched cursors, oversized and malformed events", () => {
    expect(() =>
      parseAuditFrame(`id: 8\nevent: audit\ndata: ${JSON.stringify(event)}`),
    ).toThrow();
    expect(() => parseAuditFrame("x".repeat(65_537))).toThrow();
    expect(() =>
      parseAuditFrame('id: 7\nevent: audit\ndata: {"sequence":7}'),
    ).toThrow();
  });
  it("assembles fragmented streams using bearer headers and a private tenant path", async () => {
    const frame = `id: 7\nevent: audit\ndata: ${JSON.stringify(event)}\n\n`;
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        for (const fragment of [
          frame.slice(0, 13),
          frame.slice(13, 41),
          frame.slice(41),
        ])
          controller.enqueue(encoder.encode(fragment));
        controller.close();
      },
    });
    const fetcher = vi.fn().mockResolvedValue(
      new Response(stream, {
        headers: { "Content-Type": "text/event-stream" },
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const receive = vi.fn();
    await new ApiClient(
      "https://example.invalid",
      "seller/a",
      async () => "synthetic-bearer",
    ).watchActivity(4, new AbortController().signal, receive);
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      "https://example.invalid/sellers/seller%2Fa/feed?after=4",
    );
    expect(fetcher.mock.calls[0]?.[1].headers.Authorization).toBe(
      "Bearer synthetic-bearer",
    );
    expect(receive).toHaveBeenCalledTimes(1);
  });
});

describe("evidence graph inspection", () => {
  const graph: GraphView = {
    order_id: "order",
    reference_fingerprint: null,
    backfill_required: false,
    states: {},
    explanations: [],
    nodes: [
      {
        id: "node",
        kind: "order",
        ref_id: "order",
        source: "human",
        ts: "2026-12-04T00:00:00Z",
        label: "Test order",
        data: { payment_status: "UNVERIFIED" },
      },
    ],
    edges: [],
  };
  it("opens factual node details using the keyboard", () => {
    render(<EvidenceMap graph={graph} />);
    fireEvent.keyDown(
      screen.getByRole("button", { name: "order: Test order" }),
      { key: "Enter" },
    );
    expect(screen.getByText("UNVERIFIED")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Find evidence"), {
      target: { value: "unknown" },
    });
    expect(
      screen.queryByRole("button", { name: "order: Test order" }),
    ).not.toBeInTheDocument();
  });
});
