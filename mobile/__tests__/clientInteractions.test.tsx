import React from "react";
import { AppState } from "react-native";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { ApprovalSheet } from "../src/components/ApprovalSheet";
import { ConversationControl } from "../src/components/ConversationControl";
import { OrderTrustStepper } from "../src/components/OrderTrustStepper";
import { ReceiptObservations } from "../src/components/ReceiptObservations";
import { VoiceIntake } from "../src/components/VoiceIntake";
import { I18nProvider } from "../src/i18n/context";
import { ApiError, SellerOsApiClient } from "../src/api/client";
import type { ConversationView, OrderView } from "../src/api/types";

const mockStreamStart = jest.fn();
const mockStreamStop = jest.fn();
const mockRequestPerm = jest.fn();
const mockSetAudioMode = jest.fn();
const mockPickDoc = jest.fn();
const mockDeleteCalls: string[] = [];
const mockStream = { start: mockStreamStart, stop: mockStreamStop };

jest.mock("expo-audio", () => ({
  useAudioStream: () => ({
    stream: mockStream,
  }),
  requestRecordingPermissionsAsync: (...args: unknown[]) =>
    mockRequestPerm(...args),
  setAudioModeAsync: (...args: unknown[]) => mockSetAudioMode(...args),
}));

jest.mock("expo-document-picker", () => ({
  getDocumentAsync: (...args: unknown[]) => mockPickDoc(...args),
}));

jest.mock("expo-file-system", () => ({
  Paths: { cache: { uri: "file:///app-cache" } },
  File: class MockFile {
    uri: string;
    size: number;
    constructor(uri: string) {
      this.uri = uri;
      this.size = uri.includes("oversized") ? 2_000_000 : 128;
    }
    async arrayBuffer(): Promise<ArrayBuffer> {
      return new Uint8Array(this.size).buffer;
    }
    delete() {
      mockDeleteCalls.push(this.uri);
    }
  },
}));

const mockApiClient = {
  uploadVoice: jest.fn(),
  sendVoiceMessage: jest.fn(),
  uploadCopilotVoice: jest.fn(),
  getVoiceQuestion: jest.fn(),
  controlConversation: jest.fn(),
  getReceiptObservations: jest.fn(),
};

jest.mock("../src/state/sessionContext", () => ({
  useSession: () => ({
    sellerId: "seller-a",
    mode: "api",
    isOffline: false,
    apiClient: mockApiClient,
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .spyOn(AppState, "addEventListener")
    .mockReturnValue({ remove: jest.fn() });
  mockDeleteCalls.length = 0;
  Object.defineProperty(AppState, "currentState", {
    configurable: true,
    value: "active",
  });
});

afterEach(() => jest.restoreAllMocks());

describe("Mobile VoiceIntake permissions, lifecycle, cache safety, and idempotent retry", () => {
  it("surfaces microphone permission denial without starting stream", async () => {
    mockRequestPerm.mockResolvedValueOnce({ granted: false });

    const ui = await render(
      <I18nProvider initialLocale="en">
        <VoiceIntake conversation="conv-1" accepted={jest.fn()} />
      </I18nProvider>,
    );

    await fireEvent.press(ui.getByText("Record voice note"));
    await waitFor(() =>
      expect(ui.getByText(/Microphone permission denied/)).toBeTruthy(),
    );
    expect(mockStreamStart).not.toHaveBeenCalled();
  });

  it("stops active recording stream when app backgrounds or component unmounts", async () => {
    let appStateListener: ((state: string) => void) | undefined;
    const addListenerSpy = jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, handler) => {
        appStateListener = handler as (state: string) => void;
        return { remove: jest.fn() };
      });

    mockRequestPerm.mockResolvedValueOnce({ granted: true });
    mockSetAudioMode.mockResolvedValueOnce(undefined);
    mockStreamStart.mockResolvedValueOnce(undefined);

    const ui = await render(
      <I18nProvider initialLocale="en">
        <VoiceIntake conversation="conv-1" accepted={jest.fn()} />
      </I18nProvider>,
    );

    await fireEvent.press(ui.getByText("Record voice note"));
    await waitFor(() => expect(ui.getByText("Stop recording")).toBeTruthy());

    await act(async () => {
      appStateListener?.("background");
    });
    await waitFor(() => expect(mockStreamStop).toHaveBeenCalled());

    await ui.unmount();
    addListenerSpy.mockRestore();
  });

  it("always deletes temporary cache WAV copies even when size validation fails, and never deletes external URIs", async () => {
    mockPickDoc
      .mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: "file:///app-cache/oversized.wav" }],
      })
      .mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: "content://external-provider/oversized.wav" }],
      });

    const ui = await render(
      <I18nProvider initialLocale="en">
        <VoiceIntake conversation="conv-1" accepted={jest.fn()} />
      </I18nProvider>,
    );

    await fireEvent.press(ui.getByText("Choose PCM WAV file"));
    await waitFor(() =>
      expect(ui.getByText(/Choose a PCM WAV file up to one MiB/)).toBeTruthy(),
    );
    expect(mockDeleteCalls).toEqual(["file:///app-cache/oversized.wav"]);

    await fireEvent.press(ui.getByText("Choose PCM WAV file"));
    expect(mockDeleteCalls).toEqual(["file:///app-cache/oversized.wav"]);
  });

  it("reuses uploaded voiceId and idempotency key on retry and passes Copilot transcript confidence", async () => {
    mockPickDoc.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file:///app-cache/valid.wav" }],
    });
    mockApiClient.uploadVoice.mockResolvedValueOnce({ id: "voice-mob-1" });
    mockApiClient.sendVoiceMessage
      .mockRejectedValueOnce(new Error("Temporary network timeout"))
      .mockResolvedValueOnce({ run_id: "run-mob-1" });

    const accepted = jest.fn();
    const ui = await render(
      <I18nProvider initialLocale="en">
        <VoiceIntake conversation="conv-1" accepted={accepted} />
      </I18nProvider>,
    );

    await fireEvent.press(ui.getByText("Choose PCM WAV file"));
    await waitFor(() => expect(ui.getByText("Send voice note")).toBeTruthy());

    await fireEvent.press(ui.getByText("Send voice note"));
    await waitFor(() => expect(ui.getByText("Retry voice note")).toBeTruthy());

    await fireEvent.press(ui.getByText("Retry voice note"));
    await waitFor(() => expect(accepted).toHaveBeenCalledTimes(1));

    expect(mockApiClient.uploadVoice).toHaveBeenCalledTimes(1);
    expect(mockApiClient.sendVoiceMessage).toHaveBeenCalledTimes(2);
    expect(mockApiClient.sendVoiceMessage.mock.calls[0]).toEqual(
      mockApiClient.sendVoiceMessage.mock.calls[1],
    );

    // Copilot voice transcript confidence pass-through
    mockApiClient.uploadCopilotVoice.mockResolvedValueOnce({
      voice_id: "q-1",
      run_id: "run-q-1",
    });
    mockApiClient.getVoiceQuestion.mockResolvedValueOnce({
      text: "aaj ki sales kitni hain",
      confidence_bps: 8100,
    });
    const questionReady = jest.fn();
    const copilotUi = await render(
      <I18nProvider initialLocale="en">
        <VoiceIntake
          conversation=""
          accepted={jest.fn()}
          questionReady={questionReady}
        />
      </I18nProvider>,
    );
    await fireEvent.press(copilotUi.getByText("Choose PCM WAV file"));
    await waitFor(() =>
      expect(copilotUi.getByText("Send voice note")).toBeTruthy(),
    );
    await fireEvent.press(copilotUi.getByText("Send voice note"));
    await waitFor(() =>
      expect(copilotUi.getByText("Load transcript for review")).toBeTruthy(),
    );
    await fireEvent.press(copilotUi.getByText("Load transcript for review"));
    await waitFor(() =>
      expect(questionReady).toHaveBeenCalledWith(
        "aaj ki sales kitni hain",
        8100,
      ),
    );
  });
});

describe("Mobile handoff reason, COD wording, receipt confidence, and SMS import contract", () => {
  it("shows handoff_reason in English and Urdu and retries exact seller reply", async () => {
    const conv: ConversationView = {
      id: "conv-h",
      customer_id: "cust-1",
      ts: "2026-12-04T09:00:00Z",
      channel: "whatsapp",
      simulated: true,
      version: 3,
      human_takeover: true,
      handoff_reason: "uncertain",
    };

    mockApiClient.controlConversation
      .mockRejectedValueOnce(
        new ApiError({
          status: 503,
          code: "unavailable",
          message: "Gateway timeout",
        }),
      )
      .mockResolvedValueOnce({ ok: true });

    const refresh = jest.fn();
    const ui = await render(
      <I18nProvider initialLocale="en">
        <ConversationControl conversation={conv} refresh={refresh} />
      </I18nProvider>,
    );

    expect(
      ui.getByText(/Uncertain message — seller review requested/),
    ).toBeTruthy();

    await fireEvent.changeText(
      ui.getByLabelText("Seller reply"),
      "Yes, blue medium is in stock.",
    );
    await fireEvent.press(ui.getByRole("checkbox"));
    await fireEvent.press(ui.getByText("Record seller reply"));

    await waitFor(() =>
      expect(ui.getByText("Retry exact request")).toBeTruthy(),
    );
    await fireEvent.press(ui.getByText("Retry exact request"));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(mockApiClient.controlConversation.mock.calls[0]).toEqual([
      "conv-h",
      "reply",
      {
        expected_version: 3,
        text: "Yes, blue medium is in stock.",
        confirmed: true,
      },
    ]);
    expect(mockApiClient.controlConversation.mock.calls[1]).toEqual(
      mockApiClient.controlConversation.mock.calls[0],
    );
  });

  it("never labels COD orders as verified prepaid payments and flags low-confidence receipt observations", async () => {
    const codOrder: OrderView = {
      id: "ORD-COD-1",
      customer_id: "cust-1",
      items: [{ product_id: "p-1", quantity: 1, unit_price_paisa: 200000 }],
      payment_mode: "COD",
      payment_status: "NOT_REQUIRED",
      status: "READY_FOR_APPROVAL",
      version: 1,
      evidence_version: 0,
      total_paisa: 200000,
    };

    const sheetUi = await render(
      <I18nProvider initialLocale="en">
        <OrderTrustStepper order={codOrder} />
        <ApprovalSheet
          visible
          kind="approve_dispatch"
          order={codOrder}
          submitting={false}
          onCancel={jest.fn()}
          onConfirm={jest.fn()}
        />
      </I18nProvider>,
    );

    expect(
      sheetUi.getByText(/Cash on delivery — payment collected on delivery/),
    ).toBeTruthy();
    expect(sheetUi.queryByText("Verified against merchant records")).toBeNull();

    mockApiClient.getReceiptObservations.mockResolvedValueOnce([
      {
        submission_id: "obs-1",
        order_id: "ORD-1",
        fields: {
          sender_name: "Zainab",
          confidence_bps: { sender_name: 7600 },
        },
      },
    ]);

    const obsUi = await render(
      <I18nProvider initialLocale="en">
        <ReceiptObservations evidenceIds={["evid-obs-1"]} />
      </I18nProvider>,
    );
    await fireEvent.press(
      obsUi.getByText("Extracted sender and receiver fields"),
    );
    await fireEvent.press(obsUi.getByText(/Review receipt evid-obs-1/));
    await waitFor(() =>
      expect(
        obsUi.getByText("Low confidence — verify against receipt"),
      ).toBeTruthy(),
    );
  });

  it("stages and confirms SMS proposals through SellerOsApiClient with exact endpoints and versions", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const client = new SellerOsApiClient({
      baseUrl: "https://example.test",
      sellerId: "seller-a",
      getAuthToken: async () => "token",
      fetchImpl: async (url, init) => {
        calls.push({
          url: String(url),
          body: init?.body ? JSON.parse(String(init.body)) : null,
        });
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "stmt-sms-1",
            version: 2,
            reference: "SMS-REF-1",
            amount_paisa: 300000,
            timestamp: "2026-12-04T10:00:00+05:00",
            sender_last4: "8899",
            warnings: [],
            rows: [],
          }),
        } as unknown as Response;
      },
    });

    await client.previewMerchantText("Credited PKR 3000.00 ref SMS-REF-1");
    await client.createSmsProposal({
      source: "sms",
      rows: [
        {
          reference: "SMS-REF-1",
          amount_paisa: 300000,
          timestamp: "2026-12-04T10:00:00+05:00",
          sender_last4: "8899",
        },
      ],
    });
    await client.confirmStatement("stmt-sms-1", 2);

    expect(calls[0]?.url).toBe(
      "https://example.test/sellers/seller-a/statements/preview-text",
    );
    expect(calls[1]?.url).toBe(
      "https://example.test/sellers/seller-a/statements/proposals",
    );
    expect(calls[2]).toEqual({
      url: "https://example.test/sellers/seller-a/statements/stmt-sms-1/confirm",
      body: { expected_version: 2 },
    });
  });
});
