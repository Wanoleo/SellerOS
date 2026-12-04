import { TranslatedText } from "./translated-text";
import { useEffect, useRef, useState } from "react";
import { encodeVoiceWav } from "../../../shared/audio";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import type { RunAccepted } from "../lib/contracts";
import { errorMessage } from "../lib/api";
import { Button } from "./ui/button";
import { JobStatus } from "./job-status";

type Clip = { bytes: ArrayBuffer; messageId: string; voiceId?: string };

function createAudioContext(): AudioContext {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) {
    throw new Error(
      "Audio decoding is unavailable in this browser. Choose a mono 16 kHz PCM WAV file instead.",
    );
  }
  return new Ctor();
}

export function VoiceIntake({
  conversation,
  onAccepted,
  questionReady,
}: {
  conversation: string;
  onAccepted: () => void;
  questionReady?: (text: string, confidenceBps?: number) => void;
}) {
  const { session, trackJob } = useSession();
  const { t } = useLanguage();
  const [clip, setClip] = useState<Clip>();
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [job, setJob] = useState<string>();
  const [questionId, setQuestionId] = useState("");
  const recorder = useRef<MediaRecorder | undefined>(undefined);
  const stream = useRef<MediaStream | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const discard = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const stop = () => {
      discard.current = true;
      try {
        if (recorder.current?.state === "recording") recorder.current.stop();
      } catch {
        /* Recorder already stopped. */
      }
      stream.current?.getTracks().forEach((track) => track.stop());
      if (timer.current) clearTimeout(timer.current);
      if (mounted.current) setRecording(false);
    };
    const visibility = () => {
      if (document.visibilityState === "hidden") stop();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      mounted.current = false;
      stop();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  async function record() {
    setError("");
    setNotice("");
    discard.current = false;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw new Error(
          "This browser cannot record. Choose a short PCM WAV file instead.",
        );
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1 },
        video: false,
      });
      if (!mounted.current || discard.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      const current = new MediaRecorder(media);
      recorder.current = current;
      const chunks: Blob[] = [];
      let size = 0;
      current.ondataavailable = (event) => {
        size += event.data.size;
        if (size > 10_485_760) {
          discard.current = true;
          current.stop();
          if (mounted.current) {
            setError(
              "Recording exceeds the supported size. Record a shorter clip.",
            );
          }
        } else {
          chunks.push(event.data);
        }
      };
      current.onerror = () => {
        discard.current = true;
        media.getTracks().forEach((track) => track.stop());
        if (timer.current) clearTimeout(timer.current);
        if (mounted.current) {
          setRecording(false);
          setError("Microphone recording failed. Please try again.");
        }
      };
      current.onstop = async () => {
        media.getTracks().forEach((track) => track.stop());
        if (timer.current) clearTimeout(timer.current);
        if (mounted.current) setRecording(false);
        if (discard.current || !mounted.current) return;
        setBusy(true);
        let context: AudioContext | undefined;
        try {
          context = createAudioContext();
          const audio = await context.decodeAudioData(
            await new Blob(chunks, { type: current.mimeType }).arrayBuffer(),
          );
          if (audio.duration > 30 || audio.numberOfChannels > 2)
            throw new Error("Use a clip of at most 30 seconds.");
          const samples = new Float32Array(
            audio.length * audio.numberOfChannels,
          );
          for (let c = 0; c < audio.numberOfChannels; c++) {
            const channel = audio.getChannelData(c);
            for (let i = 0; i < audio.length; i++)
              samples[i * audio.numberOfChannels + c] = channel[i] ?? 0;
          }
          const bytes = encodeVoiceWav(
            samples,
            audio.sampleRate,
            audio.numberOfChannels,
          );
          if (mounted.current && !discard.current)
            setClip({ bytes, messageId: crypto.randomUUID() });
        } catch (cause) {
          if (mounted.current) setError(errorMessage(cause));
        } finally {
          await context?.close().catch(() => undefined);
          if (mounted.current) setBusy(false);
        }
      };
      current.start(250);
      setRecording(true);
      timer.current = setTimeout(() => {
        if (current.state === "recording") current.stop();
      }, 29_000);
    } catch (cause) {
      stream.current?.getTracks().forEach((track) => track.stop());
      if (mounted.current) setError(errorMessage(cause));
    }
  }

  async function send() {
    if (!session?.api || !clip || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (questionReady) {
        const accepted = await session.api.request<{
          voice_id: string;
          run_id: string;
        }>("/copilot/voice", {
          method: "POST",
          binary: new Blob([clip.bytes], { type: "audio/wav" }),
        });
        if (!mounted.current) return;
        setQuestionId(accepted.voice_id);
        trackJob(accepted.run_id);
        setJob(accepted.run_id);
        setClip(undefined);
        onAccepted();
        return;
      }
      let voiceId = clip.voiceId;
      if (!voiceId) {
        const voice = await session.api.request<{ id: string }>(
          `/conversations/${encodeURIComponent(conversation)}/voice`,
          {
            method: "POST",
            binary: new Blob([clip.bytes], { type: "audio/wav" }),
          },
        );
        if (!mounted.current) return;
        voiceId = voice.id;
        setClip({ ...clip, voiceId });
      }
      const accepted = await session.api.request<RunAccepted>(
        `/conversations/${encodeURIComponent(conversation)}/messages`,
        {
          method: "POST",
          body: {
            type: "voice",
            voice_id: voiceId,
            client_message_id: clip.messageId,
          },
        },
      );
      if (!mounted.current) return;
      trackJob(accepted.run_id);
      setJob(accepted.run_id);
      setClip(undefined);
      onAccepted();
    } catch (cause) {
      if (mounted.current) setError(errorMessage(cause));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <section className="message-intake">
      <h3>{t(questionReady ? "Ask by voice" : "Customer voice note")}</h3>
      <p className="muted">
        {questionReady
          ? "Seller copilot question. Review and edit the transcript before asking. "
          : "Simulated incoming channel. "}
        <TranslatedText
          text={
            "Record up to 29 seconds, then send for transcription. Audio is uploaded only when you press Send."
          }
        />
      </p>
      <div className="form-stack">
        <Button
          type="button"
          variant="outline"
          disabled={busy || !!clip || !!session?.preview}
          onClick={() => {
            if (recording) recorder.current?.stop();
            else void record();
          }}
        >
          {t(recording ? "Stop recording" : "Record voice note")}
        </Button>
        <label>
          {t("Or choose mono 16 kHz PCM WAV")}
          <input
            type="file"
            accept="audio/wav,.wav"
            disabled={recording || busy || !!clip || !!session?.preview}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (file.size > 1_048_576) {
                setError("WAV exceeds one MiB.");
                return;
              }
              try {
                const bytes =
                  typeof file.arrayBuffer === "function"
                    ? await file.arrayBuffer()
                    : await new Promise<ArrayBuffer>((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onerror = () =>
                          reject(new Error("WAV file could not be read."));
                        reader.onload = () =>
                          reader.result instanceof ArrayBuffer
                            ? resolve(reader.result)
                            : reject(new Error("Invalid WAV bytes."));
                        reader.readAsArrayBuffer(file);
                      });
                if (!mounted.current) return;
                setClip({ bytes, messageId: crypto.randomUUID() });
                setError("");
              } catch (error) {
                if (mounted.current) setError(errorMessage(error));
              }
            }}
          />
        </label>
        {recording && (
          <p role="status">
            <TranslatedText
              text={
                "Microphone recording. It stops automatically at 29 seconds."
              }
            />
          </p>
        )}
        {clip && (
          <p role="status">
            <TranslatedText text={"Voice note ready:"} trailing />
            {clip.bytes.byteLength.toLocaleString()}{" "}
            <TranslatedText text={"bytes."} leading />
          </p>
        )}
        {clip && (
          <Button disabled={busy} onClick={() => void send()}>
            {t(busy ? "Submitting…" : "Send voice note")}
          </Button>
        )}
        {clip && !clip.voiceId && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setClip(undefined)}
          >
            {t("Discard voice note")}
          </Button>
        )}
        {notice && (
          <p role="status" className="info-banner">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {job && <JobStatus id={job} />}
        {questionReady && questionId && (
          <Button
            disabled={busy}
            onClick={async () => {
              if (!session?.api) return;
              setBusy(true);
              setError("");
              setNotice("");
              try {
                const transcript = await session.api.request<{
                  text: string;
                  confidence_bps: number;
                }>(`/copilot/voice/${encodeURIComponent(questionId)}`);
                if (!mounted.current) return;
                questionReady(transcript.text, transcript.confidence_bps);
                setQuestionId("");
                const pct = (transcript.confidence_bps / 100).toFixed(1);
                if (transcript.confidence_bps < 9000) {
                  setError(
                    `${t("Low confidence: correct the question before asking.")} (${pct}%)`,
                  );
                } else {
                  setNotice(
                    `${t("Transcript loaded. Review or edit the text below before asking.")} (${pct}%)`,
                  );
                }
              } catch (cause) {
                if (mounted.current) setError(errorMessage(cause));
              } finally {
                if (mounted.current) setBusy(false);
              }
            }}
          >
            {t("Load transcript for review")}
          </Button>
        )}
      </div>
    </section>
  );
}
