import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { BrandedLoader } from "../src/components/BrandedLoader";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { MobileViewportShell } from "../src/components/MobileViewportShell";
import { SignInScreen } from "../src/components/SignInScreen";
import { I18nProvider } from "../src/i18n/context";
import { PreviewStoreProvider } from "../src/preview/PreviewDataStore";
import { SessionProvider, useSession } from "../src/state/sessionContext";
import { colors } from "../src/theme/tokens";

function RootGate() {
  const { authStatus, queryClient } = useSession();

  return (
    <QueryClientProvider client={queryClient}>
      <PreviewStoreProvider>
        <MobileViewportShell>
          <StatusBar style="dark" />
          {authStatus === "booting" ? (
            <BrandedLoader />
          ) : authStatus === "signed_out" ||
            authStatus === "session_expired" ? (
            <SignInScreen />
          ) : (
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.bg },
              }}
            >
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="chat/[id]" />
              <Stack.Screen name="chat/new" />
              <Stack.Screen name="order/new" />
              <Stack.Screen name="order/[id]" />
              <Stack.Screen name="order/payment-review" />
              <Stack.Screen name="more/inventory" />
              <Stack.Screen name="more/records" />
              <Stack.Screen name="more/customers" />
              <Stack.Screen name="more/drafts" />
              <Stack.Screen name="more/activity" />
              <Stack.Screen name="more/copilot" />
              <Stack.Screen name="more/settings" />
              <Stack.Screen name="more/jobs" />
            </Stack>
          )}
        </MobileViewportShell>
      </PreviewStoreProvider>
    </QueryClientProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <SessionProvider>
          <RootGate />
        </SessionProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
