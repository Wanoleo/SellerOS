import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";
import { useSession } from "../state/sessionContext";
import { colors } from "../theme/tokens";

export function PhotoUpload({
  uploaded,
  disabled = false,
}: {
  uploaded: (id: string) => void;
  disabled?: boolean;
}) {
  const { apiClient, mode, isOffline } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasPending, setHasPending] = useState(false);
  const pending = useRef<{
    bytes: ArrayBuffer;
    mime: "image/png" | "image/jpeg" | "image/webp";
    id: string;
  } | null>(null);
  async function upload() {
    if (busy || disabled || isOffline || mode !== "api") return;
    setBusy(true);
    setError("");
    try {
      if (!pending.current) {
        const choice = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          quality: 1,
        });
        const asset = choice.assets?.[0];
        if (choice.canceled || !asset) return;
        const mime = asset.mimeType;
        if (
          mime !== "image/png" &&
          mime !== "image/jpeg" &&
          mime !== "image/webp"
        )
          throw new Error("Choose PNG, JPEG or WebP.");
        const file = new File(asset.uri);
        if (file.size > 1048576 || (asset.fileSize ?? 0) > 1048576)
          throw new Error("Photo must be no larger than 1 MiB.");
        const bytes = await file.arrayBuffer();
        if (bytes.byteLength > 1048576) throw new Error("Photo is too large.");
        pending.current = {
          bytes,
          mime,
          id: `photo-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        };
        setHasPending(true);
      }
      const value = pending.current;
      const photo = await apiClient.uploadEvidence(
        value.bytes,
        value.mime,
        value.id,
      );
      pending.current = null;
      setHasPending(false);
      uploaded(photo.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Photo unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        disabled={busy || disabled || isOffline || mode !== "api"}
        onPress={() => void upload()}
        style={{
          minHeight: 44,
          padding: 12,
          borderRadius: 8,
          backgroundColor: colors.surface,
        }}
      >
        <Text style={{ color: colors.textPrimary }}>
          {busy
            ? "Uploading."
            : hasPending
              ? "Retry exact photo upload"
              : "Choose and upload product photo (up to 1 MiB)"}
        </Text>
      </Pressable>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: colors.textSecondary }}>
          {error}
        </Text>
      )}
    </View>
  );
}
