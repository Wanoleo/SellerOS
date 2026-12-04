import { Platform } from 'react-native';

/**
 * Platform-appropriate protected key-value storage for auth session metadata.
 * - Android/iOS: delegates to expo-secure-store (Android Keystore / iOS Keychain).
 * - Web: strictly in-memory Map (never writes sensitive tokens/session data to localStorage).
 */

const memoryStore = new Map<string, string>();

const SESSION_META_KEY = 'selleros_session_meta_v1';

export interface StoredSessionMeta {
  sellerId: string;
  apiBaseUrl: string;
  businessName: string;
}

async function getSecureStoreModule(): Promise<typeof import('expo-secure-store') | null> {
  if (Platform.OS === 'web') {
    return null;
  }
  try {
    return await import('expo-secure-store');
  } catch {
    return null;
  }
}

export async function secureSetItem(key: string, value: string): Promise<void> {
  const secureStore = await getSecureStoreModule();
  if (secureStore) {
    await secureStore.setItemAsync(key, value, {
      keychainAccessible: secureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    return;
  }
  memoryStore.set(key, value);
}

export async function secureGetItem(key: string): Promise<string | null> {
  const secureStore = await getSecureStoreModule();
  if (secureStore) {
    return await secureStore.getItemAsync(key);
  }
  return memoryStore.get(key) ?? null;
}

export async function secureDeleteItem(key: string): Promise<void> {
  const secureStore = await getSecureStoreModule();
  if (secureStore) {
    await secureStore.deleteItemAsync(key);
    return;
  }
  memoryStore.delete(key);
}

export async function saveSessionMeta(meta: StoredSessionMeta): Promise<void> {
  await secureSetItem(SESSION_META_KEY, JSON.stringify(meta));
}

export async function loadSessionMeta(): Promise<StoredSessionMeta | null> {
  const raw = await secureGetItem(SESSION_META_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<StoredSessionMeta>;
    if (
      typeof parsed.sellerId === 'string' &&
      typeof parsed.apiBaseUrl === 'string' &&
      typeof parsed.businessName === 'string'
    ) {
      return {
        sellerId: parsed.sellerId,
        apiBaseUrl: parsed.apiBaseUrl,
        businessName: parsed.businessName,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearSessionMeta(): Promise<void> {
  await secureDeleteItem(SESSION_META_KEY);
}

/**
 * Deletes any temporary evidence/receipt cache files created in the app cache directory.
 * Called on sign-out and tenant switch to prevent cross-tenant residue.
 */
export async function clearSensitiveTempFiles(): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  try {
    const FileSystem = await import('expo-file-system');
    const cacheDir = (FileSystem as unknown as { cacheDirectory?: string | null }).cacheDirectory;
    if (!cacheDir) {
      return;
    }
    const evidenceDir = `${cacheDir}selleros-evidence/`;
    const deleteAsync = (
      FileSystem as unknown as {
        deleteAsync?: (uri: string, opts?: { idempotent?: boolean }) => Promise<void>;
      }
    ).deleteAsync;
    if (typeof deleteAsync === 'function') {
      await deleteAsync(evidenceDir, { idempotent: true });
    }
  } catch {
    // Best-effort cleanup; never throw on sign-out
  }
}
