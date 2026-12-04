import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import SettingsScreen from "../app/more/settings";
import { I18nProvider } from "../src/i18n/context";

const settings = {
  version: 3,
  language: "roman_ur",
  dispatch_approval_role: "owner_only",
  outbound_approval_role: "owner_only",
};
const mockPreview = {
  settings,
  reservationSettings: { version: 2, reservation_ttl_seconds: null },
  privacyPolicy: { version: 1, evidence_days: 30, chat_days: 90 },
  updateSettingsPreview: jest.fn(),
  updateReservationSettingsPreview: jest.fn(),
};
const mockApi = {
  launchScenario: jest.fn(async () => ({ note: "Synthetic chat launch only" })),
  getBusinessSettings: jest.fn(async () => settings),
  getReservationSettings: jest.fn(async () => mockPreview.reservationSettings),
  getPrivacyPolicy: jest.fn(async () => mockPreview.privacyPolicy),
  updateBusinessSettings: jest.fn(async () => settings),
  updateReservationSettings: jest.fn(
    async () => mockPreview.reservationSettings,
  ),
};
let mockMode = "api";
jest.mock("expo-router", () => ({ useRouter: () => ({ back: jest.fn() }) }));
jest.mock("../src/components/AppIcon", () => ({ AppIcon: () => null }));
jest.mock("../src/preview/PreviewDataStore", () => ({
  usePreviewStore: () => mockPreview,
}));
jest.mock("../src/state/sessionContext", () => ({
  useSession: () => ({
    sellerId: "seller-a",
    mode: mockMode,
    isOffline: false,
    apiClient: mockApi,
  }),
}));
beforeEach(() => {
  jest.clearAllMocks();
  mockMode = "api";
});

async function screen(locale: "en" | "ur" = "en") {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false, gcTime: Infinity },
            mutations: { gcTime: Infinity },
          },
        })
      }
    >
      <I18nProvider initialLocale={locale}>
        <SettingsScreen />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

it("keeps explicitly disabled reservation expiry when saving unrelated owner rules", async () => {
  const ui = await screen();
  await waitFor(() => expect(ui.getByText("Save Owner Rules")).toBeTruthy());
  await fireEvent.press(ui.getByText("Save Owner Rules"));
  await waitFor(() =>
    expect(mockApi.updateReservationSettings).toHaveBeenCalledWith({
      expected_version: 2,
      reservation_ttl_seconds: null,
    }),
  );
  expect(mockApi.updateBusinessSettings).toHaveBeenCalledWith(
    expect.objectContaining({
      dispatch_approval_role: "owner_only",
      outbound_approval_role: "owner_only",
    }),
  );
});

it("saves approval roles in the explicitly simulated preview too", async () => {
  mockMode = "preview";
  const ui = await screen();
  await fireEvent.press(ui.getByText("Save Owner Rules"));
  await waitFor(() =>
    expect(mockPreview.updateSettingsPreview).toHaveBeenCalledWith(
      expect.objectContaining({
        dispatch_approval_role: "owner_only",
        outbound_approval_role: "owner_only",
      }),
    ),
  );
  expect(mockApi.updateBusinessSettings).not.toHaveBeenCalled();
});

it("exposes Urdu owner-rule labels and a named reservation expiry switch", async () => {
  mockMode = "preview";
  const ui = await screen("ur");
  expect(ui.getByLabelText("ادائیگی ملانے کی مدت (سیکنڈ)")).toBeTruthy();
  expect(ui.getByText("مالک کے اصول محفوظ کریں")).toBeTruthy();
  expect(ui.getByRole("switch", { name: "ریزرویشن کی میعاد" })).toBeTruthy();
  expect(ui.queryByText("Save Owner Rules")).toBeNull();
});

it("uses the supported connected chat scenario and does not promise a receipt seed", async () => {
  const ui = await screen();
  await waitFor(() =>
    expect(ui.getByText("Start synthetic chats")).toBeTruthy(),
  );
  expect(ui.queryByText("Shared Receipt")).toBeNull();
  await fireEvent.press(ui.getByText("Start synthetic chats"));
  await waitFor(() =>
    expect(mockApi.launchScenario).toHaveBeenCalledWith("golden"),
  );
});
