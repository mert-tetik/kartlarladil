"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useAuthSession } from "@/features/auth/auth-client";
import { useTwaMode } from "@/features/install-app/use-twa-mode";
import {
  POST_PRACTICE_NOTIFICATION_PROMPT_EVENT,
  PUSH_ACTIVITY_DEBOUNCE_MS,
  clearPushPromptDismissed,
  disableNativeFcmPush,
  ensureBrowserPushSubscription,
  getNativeFcmToken,
  getNativePushPermission,
  getCurrentBrowserPushSubscription,
  getCurrentPushPermission,
  isNativeFcmPushAvailable,
  isPushSupported,
  requestNativePushPermission,
  readLastPushActivityPing,
  serializePushSubscription,
  unsubscribeBrowserPushSubscription,
  writeLastPushActivityPing,
} from "@/features/push/push-client";
import { PUSH_APP_SURFACE, type PushActionResult, type PushPermissionState } from "@/features/push/push-types";
import { getMobileClientHeaders } from "@/lib/mobile-client-version";
import { useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";
import { isMissionVisualTestRoute } from "@/lib/visual-test-mode";

interface PushNotificationsContextValue {
  supported: boolean;
  isPushAppSurface: boolean;
  isNativeFcmPush: boolean;
  enabled: boolean;
  permission: PushPermissionState;
  busy: boolean;
  enableNotifications: () => Promise<PushActionResult>;
  disableNotifications: () => Promise<PushActionResult>;
}

const PushNotificationsContext = createContext<PushNotificationsContextValue | null>(null);

export function PushNotificationsProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const isVisualTestMode = isMissionVisualTestRoute(pathname);
  const { user } = useAuthSession();
  const isTwa = useTwaMode();
  const isNativeFcmPush = isNativeFcmPushAvailable();
  const isSupportedAppSurface = isTwa || isNativeFcmPush;
  const supported = isPushSupported();
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const [localEnabled, setLocalEnabled] = useState<{ userId: string | null; value: boolean } | null>(null);
  const enabled = localEnabled && localEnabled.userId === (user?.id ?? null)
    ? localEnabled.value
    : Boolean(user?.profile.pushMarketingEnabled);
  const [permission, setPermission] = useState<PushPermissionState>(() => getCurrentPushPermission());
  const [busy, setBusy] = useState(false);
  const syncAttemptedRef = useRef<string | null>(null);

  const updateEnabled = useCallback((value: boolean) => {
    setLocalEnabled({ userId: user?.id ?? null, value });
  }, [user?.id]);

  useEffect(() => {
    if (!isNativeFcmPush) {
      const syncBrowserPermission = () => setPermission(getCurrentPushPermission());
      window.addEventListener("focus", syncBrowserPermission);
      document.addEventListener("visibilitychange", syncBrowserPermission);
      return () => {
        window.removeEventListener("focus", syncBrowserPermission);
        document.removeEventListener("visibilitychange", syncBrowserPermission);
      };
    }

    let active = true;
    void getNativePushPermission()
      .then((nextPermission) => {
        if (active) setPermission(nextPermission);
      })
      .catch(() => {
        if (active) setPermission("default");
      });
    return () => {
      active = false;
    };
  }, [isNativeFcmPush]);

  const postJson = useCallback(async (url: string, init?: RequestInit) => {
    const response = await fetch(url, {
      ...init,
      credentials: "same-origin",
      ...(isNativeFcmPush ? { cache: "no-store" as const } : {}),
      headers: {
        ...(isNativeFcmPush ? getMobileClientHeaders() : {}),
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });

    if (response.ok) {
      return { ok: true as const, payload: await response.json().catch(() => ({})) };
    }

    const payload = (await response.json().catch(() => ({}))) as { errorCode?: string; message?: string };
    return { ok: false as const, payload };
  }, [isNativeFcmPush]);

  const pingActivity = useCallback(
    async (force = false) => {
      if (isVisualTestMode || !user || !isSupportedAppSurface || !supported) {
        return;
      }

      const now = Date.now();
      const lastPing = readLastPushActivityPing(user.id);

      if (!force && now - lastPing < PUSH_ACTIVITY_DEBOUNCE_MS) {
        return;
      }

      writeLastPushActivityPing(user.id, now);

      await postJson(isNativeFcmPush ? "/api/mobile/v1/push/activity" : "/api/push/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ app_surface: PUSH_APP_SURFACE }),
      }).catch(() => undefined);
    },
    [isNativeFcmPush, isSupportedAppSurface, isVisualTestMode, postJson, supported, user],
  );

  const enableNotifications = useCallback(async (): Promise<PushActionResult> => {
    if (isVisualTestMode) {
      return { ok: false, message: t("push.settings.errorUnknown") };
    }

    if (!user) {
      return { ok: false, message: t("push.settings.errorAuthRequired") };
    }

    if (!supported) {
      return { ok: false, message: t("push.settings.errorUnsupported") };
    }

    if (!isSupportedAppSurface) {
      return { ok: false, message: t("push.settings.errorTwaOnly") };
    }

    if (!isNativeFcmPush && !publicKey) {
      return { ok: false, message: t("push.settings.errorNotConfigured") };
    }

    setBusy(true);
    try {
      let nextPermission: PushPermissionState;
      if (isNativeFcmPush) {
        nextPermission = await getNativePushPermission();
        if (nextPermission === "default") {
          nextPermission = await requestNativePushPermission();
        }
      } else {
        nextPermission = getCurrentPushPermission();
        if (nextPermission === "default") {
          nextPermission = await Notification.requestPermission();
        }
      }

      setPermission(nextPermission);

      if (nextPermission !== "granted") {
        updateEnabled(false);
        await postJson(isNativeFcmPush
          ? "/api/mobile/v1/push/fcm-subscriptions"
          : "/api/push/subscriptions", {
          method: "DELETE",
          body: JSON.stringify({}),
        });
        return { ok: false, message: t("push.settings.errorPermissionDenied") };
      }

      const result = isNativeFcmPush
        ? await postJson("/api/mobile/v1/push/fcm-subscriptions", {
            method: "POST",
            body: JSON.stringify({ token: await getNativeFcmToken() }),
          })
        : await (async () => {
            const subscription = await ensureBrowserPushSubscription(publicKey);
            const payload = serializePushSubscription(subscription);
            return postJson("/api/push/subscriptions", {
              method: "POST",
              body: JSON.stringify({
                subscription: payload,
                permission_state: "granted",
                app_surface: PUSH_APP_SURFACE,
              }),
            });
          })();

      if (!result.ok) {
        if (isNativeFcmPush) await disableNativeFcmPush().catch(() => undefined);
        return { ok: false, message: result.payload.message || t("push.settings.errorUnknown") };
      }

      clearPushPromptDismissed();
      updateEnabled(true);
      syncAttemptedRef.current = user.id;
      await pingActivity(true);

      return { ok: true, message: t("push.settings.enabledMessage") };
    } catch (error) {
      if (isNativeFcmPush) await disableNativeFcmPush().catch(() => undefined);
      return {
        ok: false,
        message: error instanceof Error ? error.message : t("push.settings.errorUnknown"),
      };
    } finally {
      setBusy(false);
    }
  }, [isNativeFcmPush, isSupportedAppSurface, isVisualTestMode, pingActivity, postJson, publicKey, supported, t, updateEnabled, user]);

  const disableNotifications = useCallback(async (): Promise<PushActionResult> => {
    if (isVisualTestMode) {
      return { ok: false, message: t("push.settings.errorUnknown") };
    }

    if (!user) {
      return { ok: false, message: t("push.settings.errorAuthRequired") };
    }

    setBusy(true);

    try {
      const result = isNativeFcmPush
        ? await postJson("/api/mobile/v1/push/fcm-subscriptions", {
            method: "DELETE",
            body: JSON.stringify({ token: await getNativeFcmToken().catch(() => undefined) }),
          })
        : await (async () => {
            const { endpoint } = await unsubscribeBrowserPushSubscription();
            return postJson("/api/push/subscriptions", {
              method: "DELETE",
              body: JSON.stringify(endpoint ? { endpoint } : {}),
            });
          })();

      if (!result.ok) {
        return { ok: false, message: result.payload.message || t("push.settings.errorUnknown") };
      }

      if (isNativeFcmPush) await disableNativeFcmPush().catch(() => undefined);
      updateEnabled(false);

      return { ok: true, message: t("push.settings.disabledMessage") };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : t("push.settings.errorUnknown"),
      };
    } finally {
      setBusy(false);
    }
  }, [isNativeFcmPush, isVisualTestMode, postJson, t, updateEnabled, user]);

  useEffect(() => {
    if (isVisualTestMode || !user || !isSupportedAppSurface || !supported) {
      return;
    }

    function handlePushPromptRequested() {
      const currentPermission = isNativeFcmPush ? permission : getCurrentPushPermission();

      if (
        enabled ||
        busy ||
        currentPermission === "denied"
      ) {
        return;
      }

      setPermission(currentPermission);
      void enableNotifications();
    }

    window.addEventListener(POST_PRACTICE_NOTIFICATION_PROMPT_EVENT, handlePushPromptRequested);

    return () => {
      window.removeEventListener(POST_PRACTICE_NOTIFICATION_PROMPT_EVENT, handlePushPromptRequested);
    };
  }, [busy, enableNotifications, enabled, isNativeFcmPush, isSupportedAppSurface, isVisualTestMode, permission, supported, user]);

  useEffect(() => {
    if (isVisualTestMode || !user || !isSupportedAppSurface || !supported) {
      syncAttemptedRef.current = null;
      return;
    }

    if (!enabled || permission !== "granted") {
      return;
    }

    if (syncAttemptedRef.current === user.id) {
      return;
    }

    syncAttemptedRef.current = user.id;

    void (async () => {
      if (isNativeFcmPush) {
        const token = await getNativeFcmToken();
        const result = await postJson("/api/mobile/v1/push/fcm-subscriptions", {
          method: "POST",
          body: JSON.stringify({ token }),
        });
        if (!result.ok) throw new Error(result.payload.message || "Native push registration failed.");
        return;
      }

      const existingSubscription = await getCurrentBrowserPushSubscription();

      if (!existingSubscription) {
        await enableNotifications();
      }
    })().catch(() => {
      if (syncAttemptedRef.current === user.id) syncAttemptedRef.current = null;
    });
  }, [enableNotifications, enabled, isNativeFcmPush, isSupportedAppSurface, isVisualTestMode, permission, postJson, supported, user]);

  useEffect(() => {
    void pingActivity();
  }, [pathname, pingActivity]);

  useEffect(() => {
    if (isVisualTestMode || !user || !isSupportedAppSurface || !supported) {
      return;
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void pingActivity();
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isSupportedAppSurface, isVisualTestMode, pingActivity, supported, user]);

  useEffect(() => {
    if (typeof window === "undefined" || isVisualTestMode) {
      return;
    }

    const searchParams = new URLSearchParams(window.location.search);
    const logId = searchParams.get("pushLog");
    const token = searchParams.get("pushToken");

    if (!logId || !token) {
      return;
    }

    void postJson(isNativeFcmPush ? "/api/mobile/v1/push/open" : "/api/push/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ logId, token }),
    }).catch(() => undefined);

    searchParams.delete("pushLog");
    searchParams.delete("pushToken");
    const nextSearch = searchParams.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", nextUrl);
  }, [isNativeFcmPush, isVisualTestMode, pathname, postJson]);

  const value = useMemo<PushNotificationsContextValue>(
    () => ({
      supported,
      isPushAppSurface: isSupportedAppSurface,
      isNativeFcmPush,
      enabled,
      permission,
      busy,
      enableNotifications,
      disableNotifications,
    }),
    [busy, disableNotifications, enableNotifications, enabled, isNativeFcmPush, isSupportedAppSurface, permission, supported],
  );

  return (
    <PushNotificationsContext.Provider value={value}>
      {children}
    </PushNotificationsContext.Provider>
  );
}

export function usePushNotifications() {
  const context = useContext(PushNotificationsContext);

  if (!context) {
    throw new Error("usePushNotifications must be used inside PushNotificationsProvider.");
  }

  return context;
}

export function NotificationToggle({
  enabled,
  disabled,
}: {
  enabled: boolean;
  disabled?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-7 w-12 items-center rounded-full border transition-colors",
        enabled ? "border-brand bg-brand" : "border-border bg-background-muted",
        disabled && "opacity-60",
      )}
      aria-hidden="true"
    >
      <span
        className={cn(
          "mx-1 size-5 rounded-full bg-white transition-transform",
          enabled ? "translate-x-5" : "translate-x-0",
        )}
      />
    </span>
  );
}
