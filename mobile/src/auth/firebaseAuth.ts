import { loadHostedFirebaseConfig } from "../config/hostedFirebase";
import { FirebaseApp, getApps, initializeApp } from "@firebase/app";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  Auth,
  User,
  connectAuthEmulator,
  inMemoryPersistence,
  initializeAuth,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from "@firebase/auth";
import { Platform } from "react-native";
import { getMobileEnv } from "../config/env";

/**
 * Firebase Auth wrapper for SellerOS mobile.
 *
 * Security notes:
 * - Never logs tokens, emails, or passwords.
 * - Uses in-memory persistence on web (no localStorage) and avoids plain AsyncStorage on native;
 *   non-secret session metadata (sellerId, apiBaseUrl) is stored in SecureStore via secureStorage.ts.
 * - Connects to the local Firebase Auth Emulator when EXPO_PUBLIC_FIREBASE_USE_EMULATOR=true.
 */

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let emulatorConnected = false;

async function getFirebaseApp(): Promise<FirebaseApp> {
  if (cachedApp) {
    return cachedApp;
  }
  const existing = getApps()[0];
  if (
    existing &&
    existing.options.projectId !== getMobileEnv().firebaseProjectId
  )
    throw new Error("Firebase project mismatch.");
  if (existing) {
    cachedApp = existing;
    return existing;
  }
  const env = getMobileEnv();
  const config = env.firebaseApiKey
    ? {
        apiKey: env.firebaseApiKey,
        authDomain: env.firebaseAuthDomain,
        projectId: env.firebaseProjectId,
      }
    : await loadHostedFirebaseConfig(
        env.firebaseProjectId,
        env.firebaseAuthDomain,
      );
  cachedApp = getApps()[0] ?? initializeApp(config);
  return cachedApp;
}

export async function getFirebaseAuth(): Promise<Auth> {
  if (cachedAuth) {
    return cachedAuth;
  }
  const app = await getFirebaseApp();
  if (cachedAuth) return cachedAuth;
  const env = getMobileEnv();

  // Keep Firebase auth tokens in memory rather than plain AsyncStorage/localStorage.
  // Re-authentication or emulator sign-in refreshes the bearer token safely.
  cachedAuth = initializeAuth(app, {
    persistence: inMemoryPersistence,
  });

  if (env.firebaseUseEmulator && !emulatorConnected) {
    const emulatorUrl =
      Platform.OS === "web"
        ? env.firebaseAuthEmulatorUrl.replace("10.0.2.2", "127.0.0.1")
        : env.firebaseAuthEmulatorUrl;
    connectAuthEmulator(cachedAuth, emulatorUrl, { disableWarnings: true });
    emulatorConnected = true;
  }

  return cachedAuth;
}

export async function signInWithEmulatorOrFirebase(
  email: string,
  password: string,
): Promise<{ uid: string; idToken: string }> {
  const auth = await getFirebaseAuth();
  const credential = await signInWithEmailAndPassword(
    auth,
    email.trim(),
    password,
  );
  const idToken = await credential.user.getIdToken(true);
  return { uid: credential.user.uid, idToken };
}

export async function getCurrentIdToken(): Promise<string | null> {
  const auth = await getFirebaseAuth();
  const user: User | null = auth.currentUser;
  if (!user) {
    return null;
  }
  return user.getIdToken(false);
}

export async function signOutFirebase(): Promise<void> {
  if (!cachedAuth) {
    return;
  }
  try {
    await firebaseSignOut(cachedAuth);
  } catch {
    // Ignore sign-out errors if emulator is unreachable
  }
}

export async function confirmOwnerIdentity(password: string): Promise<void> {
  const user = (await getFirebaseAuth()).currentUser;
  if (!user?.email)
    throw new Error("Sign in again before using owner controls.");
  await reauthenticateWithCredential(
    user,
    EmailAuthProvider.credential(user.email, password),
  );
  await user.getIdToken(true);
}
