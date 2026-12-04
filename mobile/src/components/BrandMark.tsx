import React from "react";
import { Image } from "react-native";

export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <Image
      source={require("../../assets/selleros-mark.png")}
      style={{ width: size, height: size }}
      resizeMode="contain"
      accessible={false}
    />
  );
}
