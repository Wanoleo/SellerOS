import { Tabs, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppIcon, AppIconName } from "../../src/components/AppIcon";
import { useI18n } from "../../src/i18n/context";
import { buttonHoverLift, glassSurfaceLight } from "../../src/theme/glass";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";

type TabRouteName = "index" | "orders" | "inbox" | "more";

const TAB_HREFS: Record<
  TabRouteName,
  "/(tabs)" | "/(tabs)/orders" | "/(tabs)/inbox" | "/(tabs)/more"
> = {
  index: "/(tabs)",
  orders: "/(tabs)/orders",
  inbox: "/(tabs)/inbox",
  more: "/(tabs)/more",
};

const TAB_ICONS: Record<TabRouteName, AppIconName> = {
  index: "grid",
  orders: "package",
  inbox: "mail",
  more: "user",
};

export default function TabsLayout() {
  const router = useRouter();
  const { t, isRtl } = useI18n();
  const insets = useSafeAreaInsets();
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showSub = Keyboard.addListener("keyboardDidShow", () =>
      setKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
      }}
      tabBar={({ state, descriptors }) =>
        keyboardVisible ? null : (
          <View
            pointerEvents="box-none"
            style={[
              styles.dockOuter,
              { paddingBottom: Math.max(insets.bottom, 12) },
            ]}
          >
            <View
              style={[
                styles.dockPill,
                glassSurfaceLight,
                isRtl && styles.rowRtl,
              ]}
            >
              {state.routes.map((route, index) => {
                const isFocused = state.index === index;
                const options = descriptors[route.key]?.options;
                const label =
                  typeof options?.title === "string"
                    ? options.title
                    : route.name;
                const routeName = (
                  route.name in TAB_ICONS ? route.name : "index"
                ) as TabRouteName;
                const iconName = TAB_ICONS[routeName];

                const onPress = () => {
                  if (!isFocused) {
                    router.navigate(TAB_HREFS[routeName]);
                  }
                };

                return (
                  <Pressable
                    key={route.key}
                    onPress={onPress}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isFocused }}
                    accessibilityLabel={label}
                    style={({ hovered, pressed }) => [
                      isFocused ? styles.activePill : styles.inactiveBtn,
                      isFocused && hovered && buttonHoverLift,
                      !isFocused && hovered && styles.inactiveBtnHover,
                      pressed && styles.pressed,
                    ]}
                  >
                    <AppIcon
                      name={iconName}
                      size={18}
                      color={isFocused ? colors.textOnPrimary : "#4B5563"}
                      strokeWidth={isFocused ? 2.2 : 1.9}
                    />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      style={[
                        styles.activeLabel,
                        !isFocused && { color: colors.textSecondary },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )
      }
    >
      <Tabs.Screen name="index" options={{ title: t.tabToday }} />
      <Tabs.Screen name="orders" options={{ title: t.tabOrders }} />
      <Tabs.Screen name="inbox" options={{ title: t.tabInbox }} />
      <Tabs.Screen name="more" options={{ title: t.tabMore }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  dockOuter: {
    alignItems: "center",
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    flexShrink: 0,
  },
  dockPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: radius.pill,
    padding: 6,
    gap: 5,
    maxWidth: 400,
    width: "100%",
  },
  rowRtl: {
    flexDirection: "row-reverse",
  },
  activePill: {
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 4,
    paddingVertical: 8,
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: touchTarget.minHeight,
  },
  activeLabel: {
    ...typography.caption,
    color: colors.textOnPrimary,
    fontWeight: "700",
    textAlign: "center",
    width: "100%",
  },
  inactiveBtn: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    gap: 4,
    paddingVertical: 8,
    minHeight: touchTarget.minHeight,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  inactiveBtnHover: {
    backgroundColor: "rgba(15, 17, 21, 0.06)",
  },
  pressed: {
    opacity: 0.78,
  },
});
