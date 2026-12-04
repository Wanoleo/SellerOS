export type AppMode = "preview" | "api";

export interface MobileEnvConfig {
  defaultMode: AppMode;
  apiBaseUrl: string;
  defaultSellerId: string;
  firebaseUseEmulator: boolean;
  firebaseAuthEmulatorUrl: string;
  firebaseProjectId: string;
  firebaseApiKey: string;
  firebaseAuthDomain: string;
}

function pickEnv(val: string | undefined, fallback: string): string {
  return typeof val === "string" && val.trim().length > 0
    ? val.trim()
    : fallback;
}

export function getMobileEnv(): MobileEnvConfig {
  const rawMode = pickEnv(
    process.env.EXPO_PUBLIC_APP_MODE,
    "preview",
  ).toLowerCase();
  const defaultMode: AppMode = rawMode === "api" ? "api" : "preview";
  const firebaseUseEmulator =
    pickEnv(process.env.EXPO_PUBLIC_FIREBASE_USE_EMULATOR, "true") !== "false";
  return {
    defaultMode,
    apiBaseUrl: pickEnv(
      process.env.EXPO_PUBLIC_API_BASE_URL,
      "http://10.0.2.2:8000",
    ).replace(/\/+$/, ""),
    defaultSellerId: pickEnv(
      process.env.EXPO_PUBLIC_DEFAULT_SELLER_ID,
      "demo-bakery",
    ),
    firebaseUseEmulator:
      pickEnv(process.env.EXPO_PUBLIC_FIREBASE_USE_EMULATOR, "true") !==
      "false",
    firebaseAuthEmulatorUrl: pickEnv(
      process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL,
      "http://10.0.2.2:9199",
    ).replace(/\/+$/, ""),
    firebaseProjectId: pickEnv(
      process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
      "demo-selleros-local",
    ),
    firebaseApiKey: pickEnv(
      process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
      firebaseUseEmulator ? "demo-emulator-api-key-not-a-secret" : "",
    ),
    firebaseAuthDomain: pickEnv(
      process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
      "demo-selleros-local.firebaseapp.com",
    ),
  };
}
