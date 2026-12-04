import { validateApiOrigin } from "../config/apiOrigin";
import { QueryClient } from "@tanstack/react-query";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { SellerOsApiClient } from "../api/client";
import {
  getCurrentIdToken,
  signInWithEmulatorOrFirebase,
  signOutFirebase,
} from "../auth/firebaseAuth";
import {
  clearSensitiveTempFiles,
  clearSessionMeta,
  loadSessionMeta,
  saveSessionMeta,
} from "../auth/secureStorage";
import { AppMode, getMobileEnv } from "../config/env";
import { PREVIEW_BUSINESS } from "../preview/fixtures";

export type AuthStatus =
  "booting" | "signed_out" | "authenticated" | "session_expired";

export interface SessionState {
  mode: AppMode;
  authStatus: AuthStatus;
  sellerId: string;
  businessName: string;
  actorUid: string | null;
  apiBaseUrl: string;
  isOffline: boolean;
  lastUpdatedAt: string | null;
}

export interface SessionContextValue extends SessionState {
  trackedJobs: string[];
  apiClient: SellerOsApiClient;
  queryClient: QueryClient;
  signIn: (params: {
    email: string;
    password: string;
    sellerId: string;
    apiBaseUrl: string;
  }) => Promise<void>;
  signOut: () => Promise<void>;
  switchSeller: (nextSellerId: string) => Promise<void>;
  enterPreviewMode: () => Promise<void>;
  exitPreviewToSignIn: () => Promise<void>;
  setOfflineSimulated: (offline: boolean) => void;
  markUpdatedNow: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function createSellerQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        staleTime: 15_000,
        gcTime: 60_000,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export function SessionProvider({
  children,
  queryClient: injectedQueryClient,
}: {
  children: React.ReactNode;
  queryClient?: QueryClient;
}) {
  const env = useMemo(() => getMobileEnv(), []);
  const [queryClient] = useState<QueryClient>(
    () => injectedQueryClient ?? createSellerQueryClient(),
  );

  const [trackedJobs, setTrackedJobs] = useState<string[]>([]);
  const trackJob = useCallback(
    (id: string) =>
      setTrackedJobs((ids) =>
        [id, ...ids.filter((old) => old !== id)].slice(0, 20),
      ),
    [],
  );
  const [mode, setMode] = useState<AppMode>(env.defaultMode);
  const [authStatus, setAuthStatus] = useState<AuthStatus>(
    env.defaultMode === "preview" ? "signed_out" : "booting",
  );
  const [sellerId, setSellerId] = useState<string>(
    env.defaultMode === "preview"
      ? PREVIEW_BUSINESS.sellerId
      : env.defaultSellerId,
  );
  const [businessName, setBusinessName] = useState<string>(
    env.defaultMode === "preview"
      ? PREVIEW_BUSINESS.businessName
      : env.defaultSellerId,
  );
  const [actorUid, setActorUid] = useState<string | null>(
    env.defaultMode === "preview" ? "preview-owner" : null,
  );
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(env.apiBaseUrl);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(
    new Date().toISOString(),
  );

  useEffect(() => {
    let active = true;
    if (env.defaultMode === "preview") {
      return () => {
        active = false;
      };
    }
    loadSessionMeta()
      .then((meta) => {
        if (!active) return;
        if (meta) {
          setSellerId(meta.sellerId);
          setApiBaseUrl(
            __DEV__
              ? validateApiOrigin(meta.apiBaseUrl, env.firebaseUseEmulator)
              : env.apiBaseUrl,
          );
          setBusinessName(meta.businessName);
        }
        // In-memory Firebase auth requires explicit sign-in on cold boot so no bearer token is stored in plain storage.
        setAuthStatus("signed_out");
      })
      .catch(() => {
        if (active) setAuthStatus("signed_out");
      });
    return () => {
      active = false;
    };
  }, [env.defaultMode, env.apiBaseUrl, env.firebaseUseEmulator]);

  const purgeTenantCaches = useCallback(async () => {
    setTrackedJobs([]);
    queryClient.clear();
    await clearSensitiveTempFiles();
  }, [queryClient]);

  const handleUnauthorized = useCallback(() => {
    void purgeTenantCaches();
    setActorUid(null);
    setAuthStatus("session_expired");
  }, [purgeTenantCaches]);

  const apiClient = useMemo(
    () =>
      new SellerOsApiClient({
        baseUrl: apiBaseUrl,
        sellerId,
        getAuthToken: () =>
          actorUid ? getCurrentIdToken() : Promise.resolve(null),
        onUnauthorized: handleUnauthorized,
        onJobAccepted: trackJob,
      }),
    [apiBaseUrl, sellerId, handleUnauthorized, trackJob, actorUid],
  );

  useEffect(() => {
    apiClient.activateCallbacks();
    return () => apiClient.deactivateCallbacks();
  }, [apiClient]);

  const signIn = useCallback(
    async (params: {
      email: string;
      password: string;
      sellerId: string;
      apiBaseUrl: string;
    }) => {
      const cleanSeller = params.sellerId.trim();
      const cleanBaseUrl = validateApiOrigin(
        params.apiBaseUrl,
        __DEV__ && env.firebaseUseEmulator,
      );
      if (!__DEV__ && cleanBaseUrl !== env.apiBaseUrl)
        throw new Error("This build uses its configured backend only.");
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(cleanSeller)) {
        throw new Error("Seller ID is required.");
      }
      await purgeTenantCaches();
      const { uid } = await signInWithEmulatorOrFirebase(
        params.email,
        params.password,
      );
      await saveSessionMeta({
        sellerId: cleanSeller,
        apiBaseUrl: cleanBaseUrl,
        businessName: cleanSeller,
      });
      setMode("api");
      setSellerId(cleanSeller);
      setBusinessName(cleanSeller);
      setApiBaseUrl(cleanBaseUrl);
      setActorUid(uid);
      setAuthStatus("authenticated");
      setLastUpdatedAt(new Date().toISOString());
    },
    [purgeTenantCaches, env.apiBaseUrl, env.firebaseUseEmulator],
  );

  const signOut = useCallback(async () => {
    apiClient.clearIdempotencyKeys();
    await signOutFirebase();
    await clearSessionMeta();
    await purgeTenantCaches();
    setActorUid(null);
    setMode("api");
    setAuthStatus("signed_out");
  }, [apiClient, purgeTenantCaches]);

  const switchSeller = useCallback(
    async (nextSellerId: string) => {
      const clean = nextSellerId.trim();
      if (!clean || clean === sellerId) {
        return;
      }
      apiClient.clearIdempotencyKeys();
      await purgeTenantCaches();
      setSellerId(clean);
      setBusinessName(clean);
      if (mode === "api") {
        await saveSessionMeta({
          sellerId: clean,
          apiBaseUrl,
          businessName: clean,
        });
      }
      setLastUpdatedAt(new Date().toISOString());
    },
    [apiClient, apiBaseUrl, mode, purgeTenantCaches, sellerId],
  );

  const enterPreviewMode = useCallback(async () => {
    apiClient.clearIdempotencyKeys();
    await purgeTenantCaches();
    setMode("preview");
    setSellerId(PREVIEW_BUSINESS.sellerId);
    setBusinessName(PREVIEW_BUSINESS.businessName);
    setActorUid("preview-owner");
    setAuthStatus("authenticated");
    setLastUpdatedAt(new Date().toISOString());
  }, [apiClient, purgeTenantCaches]);

  const exitPreviewToSignIn = useCallback(async () => {
    apiClient.clearIdempotencyKeys();
    await purgeTenantCaches();
    setMode("api");
    setActorUid(null);
    setAuthStatus("signed_out");
  }, [apiClient, purgeTenantCaches]);

  const markUpdatedNow = useCallback(() => {
    setLastUpdatedAt(new Date().toISOString());
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      trackedJobs,
      mode,
      authStatus,
      sellerId,
      businessName,
      actorUid,
      apiBaseUrl,
      isOffline,
      lastUpdatedAt,
      apiClient,
      queryClient,
      signIn,
      signOut,
      switchSeller,
      enterPreviewMode,
      exitPreviewToSignIn,
      setOfflineSimulated: setIsOffline,
      markUpdatedNow,
    }),
    [
      trackedJobs,
      mode,
      authStatus,
      sellerId,
      businessName,
      actorUid,
      apiBaseUrl,
      isOffline,
      lastUpdatedAt,
      apiClient,
      queryClient,
      signIn,
      signOut,
      switchSeller,
      enterPreviewMode,
      exitPreviewToSignIn,
      markUpdatedNow,
    ],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used within SessionProvider");
  }
  return ctx;
}
