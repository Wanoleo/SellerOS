import { initializeApp, getApps } from "@firebase/app";
import {
  connectAuthEmulator,
  initializeAuth,
  inMemoryPersistence,
  signInWithEmailAndPassword,
  signOut,
  EmailAuthProvider,
  reauthenticateWithCredential,
  type Auth,
} from "@firebase/auth";
import { loadHostedFirebaseConfig } from "./firebase-config";

let auth: Auth | undefined;
let initializing: Promise<Auth> | undefined;
export function getAuthClient(): Promise<Auth> {
  if (auth) return Promise.resolve(auth);
  initializing ??= createAuthClient().catch((error: unknown) => {
    initializing = undefined;
    throw error;
  });
  return initializing;
}

async function createAuthClient(): Promise<Auth> {
  const projectId =
    import.meta.env.VITE_FIREBASE_PROJECT_ID || "demo-selleros-local";
  const emulator =
    import.meta.env.VITE_AUTH_EMULATOR_URL ||
    (import.meta.env.DEV ? "http://127.0.0.1:9199" : "");
  let apiKey =
    import.meta.env.VITE_FIREBASE_API_KEY ||
    (import.meta.env.DEV ? "local-emulator-public-config" : "");
  const authDomain =
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`;
  if (!apiKey && !import.meta.env.DEV) {
    const hosted = await loadHostedFirebaseConfig(projectId, authDomain);
    apiKey = hosted.apiKey;
  }
  if (!apiKey || (projectId.startsWith("demo-") && !emulator))
    throw new Error(
      "Firebase public configuration is missing. See web/.env.example.",
    );
  const existing = getApps()[0];
  if (existing && existing.options.projectId !== projectId)
    throw new Error("Firebase app project mismatch.");
  const app =
    existing ??
    initializeApp({
      apiKey,
      projectId,
      authDomain,
    });
  const instance = initializeAuth(app, { persistence: inMemoryPersistence });
  if (emulator) {
    const url = new URL(emulator);
    if (
      !import.meta.env.DEV ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
      throw new Error(
        "Auth emulator is allowed only on loopback in a development build.",
      );
    connectAuthEmulator(instance, emulator, { disableWarnings: false });
  }
  auth = instance;
  return instance;
}

export async function login(email: string, password: string) {
  return (
    await signInWithEmailAndPassword(await getAuthClient(), email, password)
  ).user;
}
export async function logout() {
  if (auth) await signOut(auth);
}

export async function reauthenticate(password: string): Promise<void> {
  const user = (await getAuthClient()).currentUser;
  if (!user?.email)
    throw new Error("Sign in again before using owner controls.");
  await reauthenticateWithCredential(
    user,
    EmailAuthProvider.credential(user.email, password),
  );
  await user.getIdToken(true);
}
