import React, { useEffect } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { colors } from "../theme/tokens";
import { AppIcon } from "./AppIcon";

export function MobileViewportShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") {
      return;
    }
    const styleId = "selleros-mobile-web-polish";
    if (document.getElementById(styleId)) {
      return;
    }
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      html, body, #root {
        background-color: #ECEEF3;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
      }
      * {
        scrollbar-width: none !important;
        -ms-overflow-style: none !important;
      }
      *::-webkit-scrollbar {
        width: 0px !important;
        height: 0px !important;
        display: none !important;
      }
      input, textarea {
        outline-offset: 3px;
      }
      [role="button"], [role="tab"] {
        cursor: pointer;
        transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
                    box-shadow 160ms ease,
                    background-color 160ms ease,
                    border-color 160ms ease,
                    opacity 140ms ease;
      }
      :focus-visible { outline: 3px solid #d77528 !important; outline-offset: 3px; }
      @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
    `;
    document.head.appendChild(style);
  }, []);

  if (Platform.OS !== "web" || width <= 480) {
    return <View style={styles.nativeRoot}>{children}</View>;
  }

  const frameHeight = Math.min(860, Math.max(680, height - 40));

  return (
    <View style={styles.desktopStage}>
      <View style={[styles.phoneBezel, { height: frameHeight }]}>
        <View style={styles.statusBar}>
          <Text style={styles.statusTime}>9:41</Text>
          <View style={styles.dynamicIsland} />
          <View style={styles.statusIcons}>
            <AppIcon
              name="signal"
              size={13}
              color={colors.ink}
              strokeWidth={2.2}
            />
            <AppIcon
              name="wifi"
              size={13}
              color={colors.ink}
              strokeWidth={2.2}
            />
            <AppIcon
              name="battery"
              size={15}
              color={colors.ink}
              strokeWidth={2.1}
            />
          </View>
        </View>

        <View style={styles.phoneScreen}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  nativeRoot: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  desktopStage: {
    flex: 1,
    backgroundColor: "#ECEEF3",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  phoneBezel: {
    width: 402,
    maxWidth: "100%",
    backgroundColor: colors.bg,
    borderRadius: 46,
    borderWidth: 8,
    borderColor: "#17191F",
    overflow: "hidden",
    ...Platform.select({
      default: {
        boxShadow:
          "0px 28px 70px rgba(15, 18, 26, 0.18), 0px 4px 16px rgba(15, 18, 26, 0.08)",
      },
    }),
  },
  statusBar: {
    height: 36,
    paddingHorizontal: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.bg,
  },
  statusTime: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.ink,
    letterSpacing: -0.2,
    width: 54,
  },
  dynamicIsland: {
    width: 92,
    height: 22,
    borderRadius: 999,
    backgroundColor: "#111317",
  },
  statusIcons: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 5,
    width: 54,
  },
  phoneScreen: {
    flex: 1,
    backgroundColor: colors.bg,
    overflow: "hidden",
  },
});
