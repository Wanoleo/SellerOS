import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { AIAdvisory } from "../components/ai-advisory";

const mock = vi.hoisted(() => ({ request: vi.fn(), seller: "seller-a" }));
vi.mock("../lib/session", () => ({
  useSession: () => ({ session: { api: mock, preview: false } }),
}));
vi.mock("../lib/i18n", () => ({
  useLanguage: () => ({ locale: "en", t: (text: string) => text }),
}));
vi.mock("../components/job-status", () => ({
  JobStatus: () => <p>Background task</p>,
}));
beforeEach(() => mock.request.mockReset());

test("queued preview loads with GET retries and never stages an import", async () => {
  const loaded = vi.fn();
  mock.request.mockResolvedValueOnce({ advisory_id: "preview", run_id: "run" });
  render(
    <AIAdvisory
      task="merchant_text"
      text="Synthetic credit"
      onResult={loaded}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Request AI assistance" }),
  );
  await screen.findByRole("button", { name: "Load AI result" });
  mock.request.mockResolvedValueOnce({
    advisory_id: "preview",
    task: "merchant_text",
    ready: false,
    result: null,
  });
  fireEvent.click(screen.getByRole("button", { name: "Load AI result" }));
  await screen.findByRole("alert");
  expect(loaded).not.toHaveBeenCalled();
  const result = {
    rows: [],
    warnings: [],
    requires_confirmation: true,
    mode: "ai_preview",
  };
  mock.request.mockResolvedValueOnce({
    advisory_id: "preview",
    task: "merchant_text",
    ready: true,
    result,
  });
  fireEvent.click(screen.getByRole("button", { name: "Load AI result" }));
  await waitFor(() => expect(loaded).toHaveBeenCalledWith(result));
  expect(mock.request.mock.calls.map((call) => call[0])).toEqual([
    "/statements/extract-text",
    "/advisories/preview",
    "/advisories/preview",
  ]);
});

test("result from an unmounted customer question is never applied", async () => {
  const loaded = vi.fn();
  mock.request.mockResolvedValueOnce({ advisory_id: "preview", run_id: "run" });
  const view = render(
    <AIAdvisory task="copilot" text="Synthetic question" onResult={loaded} />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Request AI assistance" }),
  );
  await screen.findByRole("button", { name: "Load AI result" });
  let resolve!: (value: unknown) => void;
  mock.request.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Load AI result" }));
  view.unmount();
  resolve({
    task: "copilot",
    ready: true,
    result: { answer: "Old seller data" },
  });
  await Promise.resolve();
  expect(loaded).not.toHaveBeenCalled();
});
