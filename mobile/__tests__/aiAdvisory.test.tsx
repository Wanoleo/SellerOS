import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AIAdvisory } from "../src/components/AIAdvisory";
import { I18nProvider } from "../src/i18n/context";

const mockApi = {
  requestAdvisory: jest.fn(),
  getAdvisory: jest.fn(),
  getJob: jest.fn(),
};
jest.mock("../src/state/sessionContext", () => ({
  useSession: () => ({
    sellerId: "seller-a",
    mode: "api",
    isOffline: false,
    apiClient: mockApi,
  }),
}));
beforeEach(() => jest.clearAllMocks());

it("retains accepted work and retries only reading its result", async () => {
  mockApi.requestAdvisory.mockResolvedValueOnce({
    advisory_id: "preview",
    run_id: "run",
  });
  const result = {
    mode: "deterministic",
    answer: "Computed from records",
    citations: [],
    numbers: {},
    intent: "summary",
  };
  mockApi.getAdvisory
    .mockResolvedValueOnce({ task: "copilot", ready: false, result: null })
    .mockResolvedValueOnce({ task: "copilot", ready: true, result });
  mockApi.getJob.mockResolvedValueOnce({ status: "queued" });
  const loaded = jest.fn();
  const ui = await render(
    <I18nProvider>
      <AIAdvisory task="copilot" text="Synthetic question" onResult={loaded} />
    </I18nProvider>,
  );
  await fireEvent.press(ui.getByText("Request AI assistance"));
  await waitFor(() => expect(ui.getByText("Load AI result")).toBeTruthy());
  await fireEvent.press(ui.getByText("Load AI result"));
  await waitFor(() => expect(ui.getByText(/Still processing/)).toBeTruthy());
  expect(loaded).not.toHaveBeenCalled();
  await fireEvent.press(ui.getByText("Load AI result"));
  await waitFor(() => expect(loaded).toHaveBeenCalledWith(result));
  expect(mockApi.requestAdvisory).toHaveBeenCalledTimes(1);
  expect(mockApi.getAdvisory).toHaveBeenCalledTimes(2);
});
