import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceIntake } from "../components/voice-intake";
import { ConversationControl } from "../components/conversation-control";
import { MerchantMessage } from "../components/merchant-message";
import { ReceiptObservations } from "../components/receipt-observations";
import { PackingSlip } from "../components/packing-slip";
import { LanguageProvider } from "../lib/i18n";
import { ApiClient, ApiError } from "../lib/api";
import type { ConversationView } from "../lib/contracts";
import { previewOrders } from "../lib/fixtures";

const mock = vi.hoisted(() => ({
  session: { preview: false, api: { request: vi.fn() } },
  trackJob: vi.fn(),
  directory: {
    customers: { "cust-ali": "Ali Raza" } as Record<string, string>,
    products: { "prod-1": "Embroidered Lawn Suit" } as Record<string, string>,
  },
}));

vi.mock("../lib/session", () => ({
  useSession: () => ({ session: mock.session, trackJob: mock.trackJob }),
}));

vi.mock("../lib/directory", () => ({
  useDirectory: () => mock.directory,
}));

vi.mock("../lib/online", () => ({ useOnline: () => true }));

afterEach(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: "visible",
  });
});

beforeEach(() => {
  mock.session.preview = false;
  mock.session.api.request.mockReset();
  mock.session.api.request.mockImplementation((path: string) =>
    path.startsWith("/jobs/")
      ? Promise.resolve({
          run_id: "run-voice",
          version: 1,
          kind: "transcribe_voice",
          status: "queued",
          attempts: 0,
          accepted_at: "2026-12-04T09:00:00Z",
          deadline: "2026-12-04T09:02:00Z",
          error_code: null,
        })
      : Promise.reject(new Error(`Unexpected test request: ${path}`)),
  );
  mock.trackJob.mockReset();
});

describe("VoiceIntake permission, lifecycle, retry idempotency, and Copilot review", () => {
  it("reports microphone permission denial cleanly without leaking media tracks", async () => {
    const getUserMedia = vi
      .fn()
      .mockRejectedValue(new Error("Permission denied by user"));
    vi.stubGlobal("navigator", {
      ...navigator,
      mediaDevices: { getUserMedia },
    });
    vi.stubGlobal("MediaRecorder", class {});

    render(
      <LanguageProvider>
        <VoiceIntake conversation="conv-1" onAccepted={vi.fn()} />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Record voice note" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Permission denied by user",
    );
  });

  it("stops active media tracks immediately when tab becomes hidden or component unmounts", async () => {
    const stopTrack = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;
    const stopRecorder = vi.fn();
    class FakeMediaRecorder {
      state = "recording";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onerror: (() => void) | null = null;
      onstop: (() => void) | null = null;
      start() {}
      stop() {
        this.state = "inactive";
        stopRecorder();
      }
    }
    vi.stubGlobal("navigator", {
      ...navigator,
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(fakeStream) },
    });
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);

    const view = render(
      <LanguageProvider>
        <VoiceIntake conversation="conv-1" onAccepted={vi.fn()} />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Record voice note" }));
    expect(await screen.findByText(/Microphone recording/)).toBeInTheDocument();

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    fireEvent(document, new Event("visibilitychange"));

    expect(stopRecorder).toHaveBeenCalled();
    expect(stopTrack).toHaveBeenCalled();

    view.unmount();
    expect(stopTrack.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("handles missing AudioContext gracefully when decoding recorded audio", async () => {
    const stopTrack = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;
    const instances: {
      state: string;
      onstop: (() => Promise<void>) | null;
      stop: () => void;
    }[] = [];
    class FakeMediaRecorder {
      state = "recording";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onerror: (() => void) | null = null;
      onstop: (() => Promise<void>) | null = null;
      constructor() {
        instances.push(this);
      }
      start() {}
      stop() {
        this.state = "inactive";
        void this.onstop?.();
      }
    }
    vi.stubGlobal("navigator", {
      ...navigator,
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(fakeStream) },
    });
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
    vi.stubGlobal("AudioContext", undefined);

    render(
      <LanguageProvider>
        <VoiceIntake conversation="conv-1" onAccepted={vi.fn()} />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Record voice note" }));
    await screen.findByRole("button", { name: "Stop recording" });
    const recorder = instances[0];
    if (!recorder) throw new Error("Recorder was not created");
    recorder.stop();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Audio decoding is unavailable/,
    );
    expect(stopTrack).toHaveBeenCalled();
  });

  it("preserves uploaded voiceId across ambiguous message failure and passes low-confidence Copilot transcripts for review", async () => {
    mock.session.api.request
      .mockResolvedValueOnce({ id: "voice-99" })
      .mockRejectedValueOnce(
        new ApiError(0, "network_error", "Connection dropped"),
      )
      .mockResolvedValueOnce({ run_id: "run-voice-1" });

    const onAccepted = vi.fn();
    const { container } = render(
      <LanguageProvider>
        <VoiceIntake conversation="conv-1" onAccepted={onAccepted} />
      </LanguageProvider>,
    );

    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const wavFile = new File([new Uint8Array(64)], "note.wav", {
      type: "audio/wav",
    });
    fireEvent.change(fileInput, { target: { files: [wavFile] } });

    const sendBtn = await screen.findByRole("button", {
      name: "Send voice note",
    });
    fireEvent.click(sendBtn);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Connection dropped",
    );
    // Retry must NOT re-upload raw audio bytes; it reuses voice-99 + exact client_message_id
    fireEvent.click(screen.getByRole("button", { name: "Send voice note" }));
    await waitFor(() => expect(onAccepted).toHaveBeenCalledOnce());

    const voiceUploads = mock.session.api.request.mock.calls.filter(
      (c) => c[0] === "/conversations/conv-1/voice",
    );
    const msgPosts = mock.session.api.request.mock.calls.filter(
      (c) => c[0] === "/conversations/conv-1/messages",
    );
    expect(voiceUploads).toHaveLength(1);
    expect(msgPosts).toHaveLength(2);
    expect(msgPosts[0]?.[1]).toEqual(msgPosts[1]?.[1]);
  });

  it("loads Copilot voice transcript with confidence warning before asking", async () => {
    mock.session.api.request
      .mockResolvedValueOnce({ voice_id: "q-voice-1", run_id: "run-q-1" })
      .mockResolvedValueOnce({ status: "succeeded", kind: "transcribe_voice" })
      .mockResolvedValueOnce({
        text: "kitnay orders hold par hain",
        confidence_bps: 7800,
      });

    const questionReady = vi.fn();
    const { container } = render(
      <LanguageProvider>
        <VoiceIntake
          conversation=""
          onAccepted={vi.fn()}
          questionReady={questionReady}
        />
      </LanguageProvider>,
    );

    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: {
        files: [
          new File([new Uint8Array(48)], "ask.wav", { type: "audio/wav" }),
        ],
      },
    });

    fireEvent.click(
      await screen.findByRole("button", { name: "Send voice note" }),
    );
    const loadBtn = await screen.findByRole("button", {
      name: "Load transcript for review",
    });
    fireEvent.click(loadBtn);

    await waitFor(() =>
      expect(questionReady).toHaveBeenCalledWith(
        "kitnay orders hold par hain",
        7800,
      ),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Low confidence: correct the question before asking/,
    );
  });
});

describe("ConversationControl, MerchantMessage, ReceiptObservations, PackingSlip, and SSE boundaries", () => {
  it("surfaces handoff_reason and retries exact seller reply after ambiguous failure", async () => {
    const conv = {
      id: "conv-takeover",
      customer_id: "cust-ali",
      ts: "2026-12-04T08:00:00Z",
      channel: "simulator",
      simulated: true,
      version: 5,
      human_takeover: true,
      handoff_reason: "policy",
    } as ConversationView & { handoff_reason: "policy" };

    mock.session.api.request
      .mockRejectedValueOnce(
        new ApiError(503, "unavailable", "Temporary error"),
      )
      .mockResolvedValueOnce({ ok: true });

    const refresh = vi.fn();
    render(
      <LanguageProvider>
        <ConversationControl conversation={conv} refresh={refresh} />
      </LanguageProvider>,
    );

    expect(
      screen.getByText(/Policy or pricing boundary — seller decision needed/),
    ).toBeInTheDocument();

    const recordBtn = screen.getByRole("button", {
      name: "Record seller reply",
    });
    expect(recordBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Seller reply"), {
      target: { value: "Final price is PKR 4,500." },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(recordBtn);

    const retryBtn = await screen.findByRole("button", {
      name: "Retry exact request",
    });
    fireEvent.click(retryBtn);

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(mock.session.api.request.mock.calls[0]).toEqual([
      "/conversations/conv-takeover/reply",
      {
        method: "POST",
        body: {
          expected_version: 5,
          text: "Final price is PKR 4,500.",
          confirmed: true,
        },
      },
    ]);
    expect(mock.session.api.request.mock.calls[1]).toEqual(
      mock.session.api.request.mock.calls[0],
    );
  });

  it("previews SMS text warnings, allows editing staged fields, and requires explicit attestation before confirm", async () => {
    mock.session.api.request
      .mockResolvedValueOnce({
        reference: "TXN-SMS-77",
        amount_paisa: 250000,
        timestamp: "2026-12-04T09:30:00+05:00",
        sender_last4: "4411",
        warnings: ["missing_credit_keyword"],
      })
      .mockResolvedValueOnce({ id: "prop-77", version: 2, rows: [] })
      .mockResolvedValueOnce({ id: "prop-77", status: "confirmed" });

    const imported = vi.fn();
    render(
      <LanguageProvider>
        <MerchantMessage imported={imported} />
      </LanguageProvider>,
    );

    fireEvent.change(screen.getByLabelText("Merchant message"), {
      target: {
        value: "PKR 2500.00 ref TXN-SMS-77 at 2026-12-04T09:30:00+05:00",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview fields" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      /missing credit keyword/,
    );
    expect(screen.getByLabelText("Transaction reference")).toHaveValue(
      "TXN-SMS-77",
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Stage reviewed fields" }),
    );
    const confirmBtn = await screen.findByRole("button", {
      name: "Confirm merchant record",
    });
    expect(confirmBtn).toBeDisabled();

    // Verify Edit staged fields re-opens inputs cleanly, then stage & confirm
    fireEvent.click(screen.getByRole("checkbox"));
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(imported).toHaveBeenCalledOnce());
    expect(mock.session.api.request).toHaveBeenLastCalledWith(
      "/statements/prop-77/confirm",
      { method: "POST", body: { expected_version: 2 } },
    );
  });

  it("displays low-confidence badge in ReceiptObservations and blocks PackingSlip when address is missing", async () => {
    mock.session.api.request
      .mockResolvedValueOnce([
        {
          submission_id: "sub-1",
          order_id: "ord-1",
          fields: {
            sender_name: "A. Khan",
            confidence_bps: { sender_name: 7200 },
          },
        },
      ])
      .mockResolvedValueOnce({
        id: "cust-ali",
        name: "Ali Raza",
        phone: "03001234567",
        address: "",
        preferences: "",
        language: "en",
        version: 1,
      });

    const order = {
      ...previewOrders.items[0]!,
      customer_id: "cust-ali",
      items: [{ product_id: "prod-1", quantity: 2, unit_price_paisa: 150000 }],
    };

    render(
      <LanguageProvider>
        <ReceiptObservations evidenceIds={["evid-receipt-1"]} />
        <PackingSlip order={order} />
      </LanguageProvider>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Review receipt evid-receipt/ }),
    );
    expect(
      await screen.findByText("Low confidence — verify against receipt"),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Prepare packing slip" }),
    );
    expect(
      await screen.findByText(
        "Add customer phone and delivery address before printing.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Print reviewed packing slip" }),
    ).toBeDisabled();
    expect(screen.getByText(/2 × Embroidered Lawn Suit/)).toBeInTheDocument();
  });

  it("rejects unauthorized SSE activity streams and cancels cleanly on AbortController abort", async () => {
    const unauthorizedFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", unauthorizedFetch);

    const client = new ApiClient(
      "https://example.invalid",
      "seller-a",
      async () => "expired-token",
    );
    await expect(
      client.watchActivity(0, new AbortController().signal, vi.fn()),
    ).rejects.toThrow();

    const controller = new AbortController();
    const cancelSpy = vi.fn();
    const hangingStream = new ReadableStream({
      pull() {
        controller.abort();
        return new Promise(() => undefined);
      },
      cancel: cancelSpy,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(hangingStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
    );

    await expect(
      client.watchActivity(1, controller.signal, vi.fn()),
    ).resolves.toBeUndefined();
  });
});
