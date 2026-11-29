"use client";

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import {
  GlobalSubscriptionDetailsOverlay,
  type SubscriptionDetailsSelection,
} from "@/features/subscriptions/components/global-subscription-details-overlay";
import { getUserEntitlementsAction } from "@/features/subscriptions/subscription-actions";
import { useGooglePlayBilling } from "@/features/subscriptions/use-google-play-billing";
import { useGooglePlayPricing } from "@/features/subscriptions/use-google-play-pricing";
import { useTwaMode } from "@/features/install-app/use-twa-mode";
import { useAuthSession } from "@/features/auth/auth-client";
import { readLastKnownAuthUserId } from "@/features/auth/auth-identity-cache";
import { isUsableEntitlementsSnapshot } from "@/features/subscriptions/subscription-entitlement";
import type { AuthShellUser } from "@/features/auth/auth-types";
import type { SubscriptionPlan, UserEntitlements } from "@/types/domain";
import { useAppMessage } from "@/components/app-message-provider";
import { isMissionVisualTestRoute } from "@/lib/visual-test-mode";

const ENTITLEMENTS_CACHE_KEY = "foxiesdeck:entitlements";
const useHydrationLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

interface SubscriptionContextValue {
  entitlements: UserEntitlements | null;
  isLoading: boolean;
  error: string | null;
  refreshEntitlements: () => Promise<UserEntitlements | null>;
  applyVerifiedEntitlements: (next: UserEntitlements) => void;
  openSubscriptionDetails: (
    selection: SubscriptionDetailsSelection,
    options?: {
      currencyCode?: string | null;
      currentPlan?: SubscriptionPlan | null;
      onPurchaseSuccess?: () => void | Promise<void>;
    },
  ) => void;
}

interface SubscriptionDetailsRequest {
  selection: SubscriptionDetailsSelection;
  currencyCode: string | null;
  currentPlan?: SubscriptionPlan | null;
  onPurchaseSuccess?: () => void | Promise<void>;
}

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

function getEntitlementsCacheKey(userId: string) {
  return `${ENTITLEMENTS_CACHE_KEY}:${userId}`;
}

function readCachedEntitlements(userId: string | null): UserEntitlements | null {
  if (!userId) return null;

  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(getEntitlementsCacheKey(userId));
    if (!raw) return null;
    const cached: unknown = JSON.parse(raw);
    return isUsableEntitlementsSnapshot(cached) ? cached : null;
  } catch {
    return null;
  }
}

function writeCachedEntitlements(userId: string, entitlements: UserEntitlements | null) {
  if (typeof window === "undefined" || !userId) {
    return;
  }

  try {
    const cacheKey = getEntitlementsCacheKey(userId);
    if (entitlements) {
      window.localStorage.setItem(cacheKey, JSON.stringify(entitlements));
    } else {
      window.localStorage.removeItem(cacheKey);
    }
  } catch {
    // Ignore storage errors.
  }
}

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const { user, isSessionReady } = useAuthSession();
  // This key is only used to remount the cache reader when Auth confirms a
  // sign-out or a different account. It is never used for a server request.
  const lastKnownUserId = readLastKnownAuthUserId();
  const providerKey = `${user?.id ?? "guest"}:${isSessionReady ? "ready" : "pending"}:${lastKnownUserId ?? "none"}`;

  return (
    <SubscriptionProviderSession
      key={providerKey}
      userId={user?.id ?? null}
      user={user}
      isSessionReady={isSessionReady}
      lastKnownUserId={lastKnownUserId}
    >
      {children}
    </SubscriptionProviderSession>
  );
}

function SubscriptionProviderSession({
  children,
  userId,
  user,
  isSessionReady,
  lastKnownUserId,
}: {
  children: ReactNode;
  userId: string | null;
  user: AuthShellUser | null;
  isSessionReady: boolean;
  lastKnownUserId: string | null;
}) {
  const pathname = usePathname();
  const isVisualTestMode = isMissionVisualTestRoute(pathname);
  // Keep the server render and the client's hydration render identical. Read
  // browser-only cache data in a layout effect so it is applied before the
  // first hydrated paint, avoiding a one-frame Free state for returning users.
  const [entitlements, setEntitlements] = useState<UserEntitlements | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(userId));
  const [error, setError] = useState<string | null>(null);
  const [subscriptionDetailsRequest, setSubscriptionDetailsRequest] = useState<SubscriptionDetailsRequest | null>(null);
  const entitlementsRef = useRef<UserEntitlements | null>(entitlements);
  const userIdRef = useRef<string | null>(userId);
  const entitlementRevisionRef = useRef(0);
  const refreshPromiseRef = useRef<{
    revision: number;
    promise: Promise<UserEntitlements | null>;
  } | null>(null);
  const { showMessage } = useAppMessage();

  useHydrationLayoutEffect(() => {
    // A last-known account ID can hydrate a paid UI while Auth is restoring.
    // It is deliberately ignored once Auth has confirmed that there is no
    // session, and it never authorizes a server action or protected route.
    const cacheUserId = userId ?? (!isSessionReady ? lastKnownUserId : null);
    const cachedEntitlements = cacheUserId ? readCachedEntitlements(cacheUserId) : null;
    entitlementsRef.current = cachedEntitlements;
    setEntitlements(cachedEntitlements);
    setIsLoading(Boolean((userId || (!isSessionReady && lastKnownUserId)) && !cachedEntitlements));
  }, [isSessionReady, lastKnownUserId, userId]);

  useEffect(() => {
    if (error) {
      showMessage(error, "error");
    }
  }, [error, showMessage]);

  const refreshEntitlements = useCallback(async () => {
    if (isVisualTestMode) {
      setIsLoading(false);
      setError(null);
      return null;
    }

    const requestUserId = userId;
    if (!requestUserId) {
      entitlementsRef.current = null;
      setEntitlements(null);
      setIsLoading(false);
      setError(null);
      return null;
    }

    // A server read started before a verified purchase or expiry transition
    // must not be allowed to overwrite that newer state. If such a read is
    // still pending, wait for it to settle and then issue a fresh read.
    let pendingRefresh = refreshPromiseRef.current;
    while (pendingRefresh) {
      const currentRevision = entitlementRevisionRef.current;
      if (pendingRefresh.revision === currentRevision) {
        return pendingRefresh.promise;
      }

      await pendingRefresh.promise;
      if (userIdRef.current !== requestUserId) {
        return null;
      }
      pendingRefresh = refreshPromiseRef.current;
    }

    const requestRevision = entitlementRevisionRef.current;
    const hadKnownEntitlements = entitlementsRef.current !== null;
    // Cached entitlements are already authoritative enough for immediate UI
    // actions. A background refresh must not turn a usable paid UI back into a
    // loading/locked state while the server confirms the same information.
    if (!hadKnownEntitlements) {
      setIsLoading(true);
    }
    setError(null);

    const refreshRequest = (async () => {
      try {
        const result = await getUserEntitlementsAction();

        if (userIdRef.current !== requestUserId) {
          return null;
        }

        if (entitlementRevisionRef.current !== requestRevision) {
          return entitlementsRef.current;
        }

        if (result.status === "success" && result.data) {
          entitlementsRef.current = result.data;
          setEntitlements(result.data);
          writeCachedEntitlements(requestUserId, result.data);
          setIsLoading(false);
          return result.data;
        }

        // Keep the last known entitlement snapshot during transient failures.
        // Only a user with no cached snapshot should remain unresolved/locked.
        if (!hadKnownEntitlements) {
          entitlementsRef.current = null;
          setEntitlements(null);
          writeCachedEntitlements(requestUserId, null);
        }
        setError(hadKnownEntitlements ? null : result.message);
        setIsLoading(false);
        return entitlementsRef.current;
      } catch {
        if (
          userIdRef.current !== requestUserId
          || entitlementRevisionRef.current !== requestRevision
        ) {
          return entitlementsRef.current;
        }

        if (!hadKnownEntitlements) {
          entitlementsRef.current = null;
          setEntitlements(null);
          writeCachedEntitlements(requestUserId, null);
        }
        // A cached snapshot keeps the UI usable during a transient network
        // failure. There is no localized action error to show for a transport
        // failure, so leave the user-facing message silent and retry on the
        // next provider mount/explicit refresh.
        setError(null);
        setIsLoading(false);
        return entitlementsRef.current;
      }
    })();

    refreshPromiseRef.current = { revision: requestRevision, promise: refreshRequest };
    const clearRefresh = () => {
      if (refreshPromiseRef.current?.promise === refreshRequest) {
        refreshPromiseRef.current = null;
      }
    };
    void refreshRequest.then(clearRefresh, clearRefresh);

    return refreshRequest;
  }, [isVisualTestMode, userId]);

  const applyVerifiedEntitlements = useCallback((next: UserEntitlements) => {
    if (!userId) return;
    entitlementRevisionRef.current += 1;
    entitlementsRef.current = next;
    setEntitlements(next);
    setIsLoading(false);
    setError(null);
    writeCachedEntitlements(userId, next);
  }, [userId]);

  useEffect(() => {
    if (isVisualTestMode || !userId) {
      return;
    }

    startTransition(() => {
      void refreshEntitlements();
    });
  }, [isVisualTestMode, refreshEntitlements, userId]);

  const openSubscriptionDetails = useCallback<SubscriptionContextValue["openSubscriptionDetails"]>(
    (selection, options) => {
      setSubscriptionDetailsRequest({
        selection,
        currencyCode: options?.currencyCode ?? null,
        currentPlan: options?.currentPlan,
        onPurchaseSuccess: options?.onPurchaseSuccess,
      });
    },
    [],
  );

  const closeSubscriptionDetails = useCallback(() => {
    setSubscriptionDetailsRequest(null);
  }, []);

  return (
    <SubscriptionContext.Provider
      value={{ entitlements, isLoading, error, refreshEntitlements, applyVerifiedEntitlements, openSubscriptionDetails }}
    >
      {children}
      {subscriptionDetailsRequest ? (
        <SubscriptionDetailsHost
          request={subscriptionDetailsRequest}
          user={user}
          currentPlan={subscriptionDetailsRequest.currentPlan !== undefined
            ? subscriptionDetailsRequest.currentPlan
            : entitlements?.effectivePlan ?? null}
          onClose={closeSubscriptionDetails}
        />
      ) : null}
      <GooglePlayBillingSync
        disabled={isVisualTestMode || !userId}
        entitlements={entitlements}
        refreshEntitlements={refreshEntitlements}
      />
    </SubscriptionContext.Provider>
  );
}

function SubscriptionDetailsHost({
  request,
  user,
  currentPlan,
  onClose,
}: {
  request: SubscriptionDetailsRequest;
  user: AuthShellUser | null;
  currentPlan: SubscriptionPlan | null;
  onClose: () => void;
}) {
  const isTwa = useTwaMode();
  const googlePlayPricing = useGooglePlayPricing();
  const { purchase, isLoading, isSupported } = useGooglePlayBilling();

  return (
    <GlobalSubscriptionDetailsOverlay
      selection={request.selection}
      user={user}
      currentPlan={currentPlan}
      isTwa={isTwa}
      currencyCode={request.currencyCode}
      googlePlayPricing={googlePlayPricing}
      purchase={purchase}
      purchaseLoading={isLoading}
      purchaseSupported={isSupported}
      onClose={onClose}
      onPurchaseSuccess={request.onPurchaseSuccess}
    />
  );
}

function GooglePlayBillingSync({
  disabled,
  entitlements,
  refreshEntitlements,
}: {
  disabled: boolean;
  entitlements: UserEntitlements | null;
  refreshEntitlements: () => Promise<UserEntitlements | null>;
}) {
  const isTwa = useTwaMode();
  const { isSupported, restorePurchases } = useGooglePlayBilling();
  const syncPromiseRef = useRef<Promise<void> | null>(null);
  const lastSyncAtRef = useRef(0);

  const syncWithGooglePlay = useCallback(async (force = false) => {
    if (disabled) return;

    if (!isTwa) {
      if (force) await refreshEntitlements();
      return;
    }

    if (!isSupported) {
      if (force) await refreshEntitlements();
      return;
    }

    if (syncPromiseRef.current) {
      await syncPromiseRef.current;
      return;
    }

    const now = Date.now();
    if (!force && now - lastSyncAtRef.current < 15_000) return;
    lastSyncAtRef.current = now;

    const syncPromise = (async () => {
      try {
        await restorePurchases();
      } catch {
        // The server snapshot remains the fallback during a Play/API outage.
        await refreshEntitlements();
      }
    })();
    syncPromiseRef.current = syncPromise;

    try {
      await syncPromise;
    } finally {
      if (syncPromiseRef.current === syncPromise) {
        syncPromiseRef.current = null;
      }
    }
  }, [disabled, isSupported, isTwa, refreshEntitlements, restorePurchases]);

  useEffect(() => {
    if (disabled || !isTwa || !isSupported) return;

    void syncWithGooglePlay().catch(() => undefined);

    const syncWhenVisible = () => {
      if (document.visibilityState === "visible") {
        void syncWithGooglePlay().catch(() => undefined);
      }
    };
    const syncOnPageShow = () => void syncWithGooglePlay().catch(() => undefined);

    document.addEventListener("visibilitychange", syncWhenVisible);
    window.addEventListener("pageshow", syncOnPageShow);
    window.addEventListener("focus", syncWhenVisible);

    return () => {
      document.removeEventListener("visibilitychange", syncWhenVisible);
      window.removeEventListener("pageshow", syncOnPageShow);
      window.removeEventListener("focus", syncWhenVisible);
    };
  }, [disabled, isSupported, isTwa, syncWithGooglePlay]);

  const effectivePlan = entitlements?.effectivePlan ?? null;
  const endsAt = entitlements?.endsAt ?? null;

  useEffect(() => {
    if (disabled || !endsAt || !effectivePlan || effectivePlan === "free") return;

    const expiresAt = new Date(endsAt).getTime();
    if (!Number.isFinite(expiresAt)) return;

    let timeoutId: number | undefined;
    const synchronizeAtDeadline = () => {
      const remainingMs = expiresAt - Date.now();
      if (remainingMs > 0) {
        timeoutId = window.setTimeout(
          synchronizeAtDeadline,
          Math.min(remainingMs, 2_147_000_000),
        );
        return;
      }

      // Don't locally revoke a Play entitlement before asking Google to
      // confirm a renewal, cancellation, or expiry. Supabase is the fallback.
      void syncWithGooglePlay(true).catch(() => undefined);
    };

    timeoutId = window.setTimeout(
      synchronizeAtDeadline,
      Math.max(0, Math.min(expiresAt - Date.now(), 2_147_000_000)),
    );

    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [disabled, effectivePlan, endsAt, syncWithGooglePlay]);

  return null;
}

export function useSubscription(): SubscriptionContextValue {
  const context = useContext(SubscriptionContext);

  if (!context) {
    throw new Error("useSubscription must be used inside SubscriptionProvider.");
  }

  return context;
}
