import { TranslatedText } from "./TranslatedText";
import { useTextCopy, useTextLocale } from "../i18n/context";
import { activityExplanation } from "../../../shared/activityLabels";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSession } from "../state/sessionContext";
import { useAppActive } from "../state/useAppActive";
import { ApiError } from "../api/client";
import type { AuditView } from "../api/types";
import { colors } from "../theme/tokens";
import { useIsFocused } from "expo-router";

export function LiveActivity() {
  const copy = useTextCopy();
  const locale = useTextLocale();
  const { apiClient, sellerId, mode, isOffline } = useSession();
  const active = useAppActive();
  const focused = useIsFocused();
  const [enabled, setEnabled] = useState(false);
  const [events, setEvents] = useState<AuditView[]>([]);
  const [status, setStatus] = useState("");
  const cursor = useRef(0);
  useEffect(() => {
    if (!enabled || !active || !focused || isOffline || mode !== "api") return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController;
    let failures = 0;
    async function connect() {
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 40000);
      setStatus("Connecting to live audit feed.");
      let retry = true;
      try {
        await apiClient.watchActivity(
          cursor.current,
          controller.signal,
          (event) => {
            if (disposed || !event.sequence || event.sequence <= cursor.current)
              return;
            cursor.current = event.sequence;
            failures = 0;
            setStatus("Receiving live audit events.");
            setEvents((previous) => [event, ...previous].slice(0, 50));
          },
        );
      } catch (cause) {
        if (!disposed)
          setStatus(
            cause instanceof Error ? cause.message : "Feed disconnected.",
          );
        if (cause instanceof ApiError && [401, 403, 404].includes(cause.status))
          retry = false;
        failures += 1;
      } finally {
        clearTimeout(timeout);
        if (!disposed && retry)
          timer = setTimeout(
            () => void connect(),
            Math.min(30000, 1000 * 2 ** Math.min(failures, 5)),
          );
      }
    }
    void connect();
    return () => {
      disposed = true;
      clearTimeout(timer);
      controller?.abort();
    };
  }, [apiClient, sellerId, enabled, active, focused, isOffline, mode]);
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: enabled }}
        disabled={mode !== "api" || isOffline}
        style={{ minHeight: 44, padding: 10 }}
        onPress={() => setEnabled((value) => !value)}
      >
        <Text style={{ color: colors.textPrimary }}>
            {copy(enabled ? "Pause live activity" : "Connect live activity")}
        </Text>
      </Pressable>
      {enabled && (
        <>
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: colors.textSecondary }}
          >
              {copy(!active ? "Paused while app is in background." : status)}
          </Text>
          <Text style={{ color: colors.textSecondary }}>
            <TranslatedText text={"Last"} trailing />
            {events.length}{" "}
            <TranslatedText
              text={"received events. Full audit pages remain below."}
              leading
            />
          </Text>
          {events.slice(0, 10).map((event) => (
            <Text key={event.id} style={{ color: colors.textSecondary }}>
              {event.sequence} · {event.action} · {event.actor_id} ·{" "}
              {event.created_at}
                {"\n"}{activityExplanation(event.action, locale)}
            </Text>
          ))}
        </>
      )}
    </View>
  );
}
