import { TranslatedText } from "./TranslatedText";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSession } from "../state/sessionContext";
import { PhotoUpload } from "./PhotoUpload";
import { colors } from "../theme/tokens";

export function ProductPhotoIntake({
  conversation,
  refresh,
}: {
  conversation: string;
  refresh: () => void;
}) {
  const { apiClient, mode, isOffline } = useSession();
  const [photo, setPhoto] = useState<{ id: string; client: string }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function send() {
    if (!photo || busy || isOffline || mode !== "api") return;
    setBusy(true);
    setMessage("");
    try {
      await apiClient.sendProductPhoto(conversation, photo.id, photo.client);
      setPhoto(undefined);
      setMessage(
        "Identification queued. Refresh the conversation after processing. Quantity and a fresh confirmation are still required.",
      );
      refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Photo unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.textSecondary }}>
        <TranslatedText
          text={
            "Simulated customer product photo. This does not confirm an order or payment."
          }
        />
      </Text>
      <PhotoUpload
        disabled={busy || !!photo}
        uploaded={(id) =>
          setPhoto({
            id,
            client: `photo-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          })
        }
      />
      {photo && (
        <Pressable
          accessibilityRole="button"
          disabled={busy || isOffline}
          style={{ minHeight: 44, padding: 12 }}
          onPress={() => void send()}
        >
          <Text style={{ color: colors.textPrimary }}>
            <TranslatedText text={"Identify this product"} />
          </Text>
        </Pressable>
      )}
      {!!message && (
        <Text accessibilityRole="alert" style={{ color: colors.textSecondary }}>
          {message}
        </Text>
      )}
    </View>
  );
}
