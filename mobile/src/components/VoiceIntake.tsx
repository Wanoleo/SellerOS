import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import {
  useAudioStream,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from "expo-audio";
import type { AudioStreamBuffer } from "expo-audio";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import { encodeVoiceWav } from "../../../shared/audio";
import { useI18n } from "../i18n/context";
import { useSession } from "../state/sessionContext";
import { generateIdempotencyKey } from "../utils/idempotency";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../theme/tokens";

type Clip = { bytes: ArrayBuffer; id: string; voiceId?: string };

export function VoiceIntake({
  conversation,
  accepted,
  questionReady,
}: {
  conversation: string;
  accepted: () => void;
  questionReady?: (text: string, confidenceBps?: number) => void;
}) {
  const { apiClient, mode, isOffline } = useSession();
  const { isRtl } = useI18n();
  const [clip, setClip] = useState<Clip>();
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [questionId, setQuestionId] = useState("");
  const chunks = useRef<Float32Array[]>([]);
  const capturing = useRef(false);
  const size = useRef(0);
  const format = useRef({ sampleRate: 16000, channels: 1 });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);
  const stopStream = useRef<() => void>(() => undefined);

  const onBuffer = useCallback(
    (buffer: AudioStreamBuffer) => {
      if (!capturing.current) return;
      size.current += buffer.data.byteLength;
      if (size.current > 16_777_216) {
        capturing.current = false;
        chunks.current = [];
        stopStream.current();
        if (mounted.current) {
          setRecording(false);
          setError(
            isRtl
              ? "ریکارڈنگ مقررہ حد سے بڑی ہے۔ براہ کرم مختصر وائس نوٹ ریکارڈ کریں۔"
              : "Recording exceeds the supported size. Record a shorter note.",
          );
        }
        return;
      }
      if (
        chunks.current.length &&
        (format.current.channels !== buffer.channels ||
          format.current.sampleRate !== buffer.sampleRate)
      ) {
        capturing.current = false;
        chunks.current = [];
        stopStream.current();
        if (mounted.current) {
          setRecording(false);
          setError(
            isRtl
              ? "مائیکروفون فارمیٹ تبدیل ہو گیا۔ براہ کرم دوبارہ ریکارڈ کریں۔"
              : "Microphone format changed. Please record again.",
          );
        }
        return;
      }
      format.current = {
        sampleRate: buffer.sampleRate,
        channels: buffer.channels,
      };
      chunks.current.push(new Float32Array(buffer.data.slice(0)));
    },
    [isRtl],
  );

  const { stream } = useAudioStream({
    sampleRate: 16000,
    channels: 1,
    encoding: "float32",
    onBuffer,
  });

  const discard = useCallback(() => {
    capturing.current = false;
    chunks.current = [];
    size.current = 0;
    try {
      stream.stop();
    } catch {
      /* Stream may already have been released. */
    }
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = undefined;
    }
  }, [stream]);

  useEffect(() => {
    mounted.current = true;
    stopStream.current = () => {
      try {
        stream.stop();
      } catch {
        /* Already stopped. */
      }
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = undefined;
      }
    };
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        discard();
        if (mounted.current) {
          setRecording(false);
        }
      }
    });
    return () => {
      mounted.current = false;
      listener.remove();
      discard();
    };
  }, [discard, stream]);

  const finish = useCallback(() => {
    capturing.current = false;
    try {
      stream.stop();
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = undefined;
      }
      const samples = new Float32Array(
        chunks.current.reduce((count, item) => count + item.length, 0),
      );
      let offset = 0;
      for (const chunk of chunks.current) {
        samples.set(chunk, offset);
        offset += chunk.length;
      }
      const bytes = encodeVoiceWav(
        samples,
        format.current.sampleRate,
        format.current.channels,
      );
      if (mounted.current) {
        setClip({ bytes, id: generateIdempotencyKey("voice") });
      }
    } catch (cause) {
      if (mounted.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : isRtl
              ? "ریکارڈنگ مکمل نہیں ہو سکی۔"
              : "Could not finish recording.",
        );
      }
    } finally {
      chunks.current = [];
      if (mounted.current) {
        setRecording(false);
      }
    }
  }, [isRtl, stream]);

  async function start() {
    setBusy(true);
    setError("");
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!mounted.current || AppState.currentState !== "active") return;
      if (!permission.granted) {
        throw new Error(
          isRtl
            ? "مائیکروفون کی اجازت مسترد کر دی گئی۔ آپ متبادل طور پر PCM WAV فائل منتخب کر سکتے ہیں۔"
            : "Microphone permission denied. You can choose a WAV file instead.",
        );
      }
      await setAudioModeAsync({
        allowsRecording: true,
        allowsBackgroundRecording: false,
      });
      if (!mounted.current || AppState.currentState !== "active") return;
      chunks.current = [];
      size.current = 0;
      capturing.current = true;
      await stream.start();
      if (!mounted.current || AppState.currentState !== "active") {
        discard();
        return;
      }
      setRecording(true);
      timer.current = setTimeout(finish, 29_000);
    } catch (cause) {
      discard();
      if (mounted.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : isRtl
              ? "مائیکروفون دستیاب نہیں۔"
              : "Microphone unavailable.",
        );
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  async function choose() {
    let copiedFile: File | null = null;
    const cachePrefix = Paths.cache.uri.replace(/\/+$/, "") + "/";
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["audio/wav", "audio/x-wav"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (!mounted.current) return;
      const asset = !result.canceled && result.assets?.[0];
      if (!asset) return;
      const file = new File(asset.uri);
      if (file.uri.startsWith(cachePrefix)) {
        copiedFile = file;
      }
      if (!file.size || file.size > 1_048_576) {
        throw new Error(
          isRtl
            ? "زیادہ سے زیادہ 1 MiB اور 30 سیکنڈ تک کی PCM WAV فائل منتخب کریں۔"
            : "Choose a PCM WAV file up to one MiB and 30 seconds.",
        );
      }
      const bytes = await file.arrayBuffer();
      if (!mounted.current) return;
      setClip({ bytes, id: generateIdempotencyKey("voice") });
      setError("");
    } catch (cause) {
      if (mounted.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : isRtl
              ? "وائس فائل پڑھی نہیں جا سکی۔"
              : "Could not read voice file.",
        );
      }
    } finally {
      if (copiedFile) {
        try {
          copiedFile.delete();
        } catch {
          /* Ignore cache cleanup errors. */
        }
      }
    }
  }

  async function send() {
    if (!clip || busy || mode !== "api" || isOffline) return;
    setBusy(true);
    setError("");
    try {
      if (questionReady) {
        const question = await apiClient.uploadCopilotVoice(
          clip.bytes,
          clip.id,
        );
        if (!mounted.current) return;
        setQuestionId(question.voice_id);
        setClip(undefined);
        setStatus(
          isRtl
            ? `وائس ٹرانسکرپشن قطار میں ہے (${question.run_id})۔ تیار ہونے پر تحریر لوڈ کر کے چیک کریں۔`
            : `Transcription queued: ${question.run_id}. Load and review the transcript when ready.`,
        );
        accepted();
        return;
      }
      let voiceId = clip.voiceId;
      if (!voiceId) {
        const voice = await apiClient.uploadVoice(
          conversation,
          clip.bytes,
          clip.id,
        );
        if (!mounted.current) return;
        voiceId = voice.id;
        setClip({ ...clip, voiceId });
      }
      const job = await apiClient.sendVoiceMessage(
        conversation,
        voiceId,
        clip.id,
      );
      if (!mounted.current) return;
      setClip(undefined);
      setStatus(
        isRtl
          ? `ٹرانسکرپشن قطار میں ہے (${job.run_id})۔ پیشرفت کے لیے ٹاسکس دیکھیں۔`
          : `Transcription queued: ${job.run_id}. Open Tasks for progress.`,
      );
      accepted();
    } catch (cause) {
      if (mounted.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : isRtl
              ? "وائس نوٹ جمع نہیں ہو سکا۔ وہی نوٹ دوبارہ بھیجیں۔"
              : "Voice submission failed. Retry the same note.",
        );
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  const disabled = mode === "preview" || isOffline || busy;

  return (
    <View style={styles.card}>
      <Text style={[styles.title, isRtl && styles.textRtl]}>
        {questionReady
          ? isRtl
            ? "کوپائلٹ کے لیے آواز سے سوال"
            : "Seller copilot voice question"
          : isRtl
            ? "گاہک کا وائس نوٹ · نقلی چینل"
            : "Customer voice note · simulated channel"}
      </Text>

      <Text style={[styles.sub, isRtl && styles.textRtl]}>
        {mode === "preview"
          ? isRtl
            ? "لائیو وائس ٹرانسکرپشن کے لیے API موڈ میں سائن ان کریں۔"
            : "Sign in to API mode to record or upload a PCM WAV voice note."
          : isRtl
            ? "29 سیکنڈ تک ریکارڈ کریں۔ آڈیو صرف 'بھیجیں' دبانے پر اپ لوڈ ہوتی ہے۔"
            : "Record up to 29 seconds. Audio is uploaded only after you tap Send."}
      </Text>

      {questionReady && questionId ? (
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          style={[styles.primaryBtn, disabled && styles.disabled]}
          onPress={async () => {
            setBusy(true);
            setError("");
            try {
              const transcript = await apiClient.getVoiceQuestion(questionId);
              if (!mounted.current) return;
              questionReady(transcript.text, transcript.confidence_bps);
              setQuestionId("");
              setStatus(
                transcript.confidence_bps < 9000
                  ? isRtl
                    ? "کم اعتماد: پوچھنے سے پہلے سوال کی تحریر درست کریں۔"
                    : "Low confidence: correct the question before asking."
                  : isRtl
                    ? "سوال چیک کریں اور پھر پوچھیں دبائیں۔"
                    : "Review the question, then tap Ask.",
              );
            } catch (cause) {
              if (mounted.current) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : isRtl
                      ? "تحریر ابھی دستیاب نہیں۔"
                      : "Transcript unavailable.",
                );
              }
            } finally {
              if (mounted.current) setBusy(false);
            }
          }}
        >
          <Text style={styles.primaryBtnText}>
            {isRtl
              ? "جائزے کے لیے تحریر لوڈ کریں"
              : "Load transcript for review"}
          </Text>
        </Pressable>
      ) : null}

      <View style={[styles.actionsRow, isRtl && styles.rowRtl]}>
        <Pressable
          accessibilityRole="button"
          disabled={disabled || !!clip}
          onPress={() => {
            if (recording) finish();
            else void start();
          }}
          style={[
            recording ? styles.dangerBtn : styles.secondaryBtn,
            (disabled || !!clip) && styles.disabled,
          ]}
        >
          <Text
            style={recording ? styles.primaryBtnText : styles.secondaryBtnText}
          >
            {recording
              ? isRtl
                ? "ریکارڈنگ روکیں"
                : "Stop recording"
              : isRtl
                ? "وائس نوٹ ریکارڈ کریں"
                : "Record voice note"}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={disabled || recording || !!clip}
          onPress={() => void choose()}
          style={[
            styles.secondaryBtn,
            (disabled || recording || !!clip) && styles.disabled,
          ]}
        >
          <Text style={styles.secondaryBtnText}>
            {isRtl ? "PCM WAV فائل چنیں" : "Choose PCM WAV file"}
          </Text>
        </Pressable>
      </View>

      {recording ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.liveText, isRtl && styles.textRtl]}
        >
          {isRtl ? "مائیکروفون ریکارڈنگ جاری ہے…" : "Microphone recording…"}
        </Text>
      ) : null}

      {clip ? (
        <View style={styles.clipBox}>
          <Text style={[styles.sub, isRtl && styles.textRtl]}>
            {isRtl
              ? `${clip.bytes.byteLength} بائٹس تیار ہیں`
              : `${clip.bytes.byteLength} bytes ready`}
          </Text>
          <View style={[styles.actionsRow, isRtl && styles.rowRtl]}>
            <Pressable
              accessibilityRole="button"
              disabled={disabled}
              onPress={() => void send()}
              style={[styles.primaryBtn, disabled && styles.disabled]}
            >
              <Text style={styles.primaryBtnText}>
                {clip.voiceId
                  ? isRtl
                    ? "وہی وائس نوٹ دوبارہ بھیجیں"
                    : "Retry voice note"
                  : isRtl
                    ? "وائس نوٹ بھیجیں"
                    : "Send voice note"}
              </Text>
            </Pressable>
            {!clip.voiceId ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => setClip(undefined)}
                style={[styles.secondaryBtn, busy && styles.disabled]}
              >
                <Text style={styles.secondaryBtnText}>
                  {isRtl ? "ختم کریں" : "Discard"}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {!!error && (
        <View style={styles.errorBox} accessibilityRole="alert">
          <Text style={[styles.errorText, isRtl && styles.textRtl]}>
            {error}
          </Text>
        </View>
      )}

      {!!status && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.statusText, isRtl && styles.textRtl]}
        >
          {status}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.xs + 2,
  },
  title: {
    ...typography.cardTitle,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  sub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  actionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  rowRtl: {
    flexDirection: "row-reverse",
  },
  textRtl: {
    textAlign: "right",
  },
  primaryBtn: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  dangerBtn: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.red,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textOnPrimary,
  },
  secondaryBtn: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    ...typography.caption,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  clipBox: {
    gap: spacing.xs,
    paddingTop: 4,
  },
  liveText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.red,
  },
  errorBox: {
    backgroundColor: colors.redBg,
    borderColor: colors.redBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  errorText: {
    ...typography.caption,
    color: colors.red,
  },
  statusText: {
    ...typography.caption,
    color: colors.emerald,
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.48,
  },
});
