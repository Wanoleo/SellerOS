import { useI18n } from "../i18n/context";
import { TranslatedText } from "./TranslatedText";
import React, { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { colors, typography } from "../theme/tokens";
import { BrandMark } from "./BrandMark";

export function BrandedLoader() {
  const { copy } = useI18n();

  const [rotation] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let animation: Animated.CompositeAnimation | undefined;
    let active = true;
    const update = (reduced: boolean) => {
      animation?.stop();
      rotation.setValue(0);
      if (!reduced && active) {
        animation = Animated.loop(
          Animated.timing(rotation, {
            toValue: 1,
            duration: 1800,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
        );
        animation.start();
      }
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(update);
    const listener = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      update,
    );
    return () => {
      active = false;
      animation?.stop();
      listener.remove();
    };
  }, [rotation]);
  return (
    <View
      style={styles.container}
      accessibilityRole="progressbar"
      accessibilityLabel={copy("Loading SellerOS")}
    >
      <View style={styles.symbol}>
        <Animated.View
          style={[
            styles.ring,
            {
              transform: [
                {
                  rotate: rotation.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["0deg", "360deg"],
                  }),
                },
              ],
            },
          ]}
        />
        <BrandMark size={58} />
      </View>
      <Text style={styles.brand}>
        <TranslatedText text={"SellerOS"} />
      </Text>
      <Text style={styles.caption}>
        <TranslatedText text={"Preparing your workspace"} />
      </Text>
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.tray,
    gap: 14,
  },
  symbol: {
    width: 112,
    height: 112,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  ring: {
    position: "absolute",
    width: 108,
    height: 108,
    borderRadius: 54,
    borderWidth: 2,
    borderColor: "#E8EBEF",
    borderTopColor: "#EF6B20",
  },
  brand: {
    ...typography.heroTitle,
    color: colors.ink,
    fontSize: 24,
    letterSpacing: -0.8,
  },
  caption: { ...typography.caption, color: colors.textSecondary },
});
