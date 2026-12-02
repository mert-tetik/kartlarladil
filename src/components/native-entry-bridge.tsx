"use client";

import { useEffect, useMemo } from "react";
import { useAuthSession } from "@/features/auth/auth-client";
import { useInventoryStore } from "@/features/inventory/inventory-store";
import { joinInventoryCards } from "@/features/inventory/inventory-selectors";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { hasSupabaseBrowserConfig } from "@/lib/supabase/config";
import { getGoogleOAuthRedirectTo } from "@/features/auth/google-oauth-redirects";
import { markGoogleAuthPending } from "@/features/auth/google-auth-flow";
import { sendTwaAnalyticsEvent } from "@/lib/twa-analytics";
import { trackAnalyticsEvent } from "@/lib/analytics-events";
import { useLocale } from "@/i18n/locale-provider";

export const NATIVE_ENTRY_INTENT_EVENT = "foxiesdeck:native-entry-intent";

export type NativeEntryIntent = {
  intent: string;
  payload?: Record<string, unknown> | null;
};

declare global {
  interface Window {
    FoxiesDeckNativeEntry?: {
      reportAuthError?: (message: string) => void;
      reportAuthConfirmation?: (message: string) => void;
    };
    __foxiesDeckNativeOpenIntent?: (
      intent: string,
      payload?: Record<string, unknown> | null,
    ) => void;
    __foxiesDeckNativeStartGoogleAuth?: (register: boolean, nextPath: string) => void;
    __foxiesDeckNativeSubmitEmailAuth?: (payload: string) => void;
    __foxiesDeckNativeTrack?: (eventName: string) => void;
  }
}

function notifyNative(method: "reportAuthError" | "reportAuthConfirmation", message: string) {
  try {
    window.FoxiesDeckNativeEntry?.[method]?.(message);
  } catch {
    // Native callbacks are optional; the web flow remains authoritative.
  }
}

function getNativeAuthDestination(nextPath: string | undefined) {
  const destination = nextPath ?? "/";
  if (typeof window === "undefined" || !window.FoxiesDeckNativeEntry) return destination;

  try {
    const url = new URL(destination, window.location.origin);
    if (url.pathname === "/") url.pathname = "/native-launch";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/native-launch";
  }
}

export function NativeEntryBridge() {
  const { locale } = useLocale();
  const { user, isSessionReady } = useAuthSession();
  const inventory = useInventoryStore((state) => state.cards);
  const inventoryHydrated = useInventoryStore((state) => state.hydrated);
  const joinedCards = useMemo(() => joinInventoryCards(inventory), [inventory]);

  useEffect(() => {
    window.__foxiesDeckNativeOpenIntent = (intent, payload = null) => {
      if (!intent || !/^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/.test(intent)) return;
      window.dispatchEvent(new CustomEvent<NativeEntryIntent>(NATIVE_ENTRY_INTENT_EVENT, {
        detail: { intent, payload },
      }));
    };

    window.__foxiesDeckNativeStartGoogleAuth = async (register, nextPath) => {
      if (!hasSupabaseBrowserConfig()) {
        notifyNative("reportAuthError", "Supabase is not configured.");
        return;
      }

      try {
        const supabase = createSupabaseBrowserClient();
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: getGoogleOAuthRedirectTo(window.location.origin, nextPath, true),
            queryParams: { prompt: "select_account" },
            skipBrowserRedirect: true,
          },
        });
        if (error || !data.url) {
          notifyNative("reportAuthError", "Google sign-in could not be started.");
          return;
        }
        markGoogleAuthPending();
        window.location.assign(data.url);
      } catch {
        notifyNative("reportAuthError", "Google sign-in could not be started.");
      }
    };

    window.__foxiesDeckNativeSubmitEmailAuth = async (serializedPayload) => {
      try {
        const response = await fetch("/api/native-auth", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "same-origin",
          body: serializedPayload,
        });
        const result = await response.json().catch(() => null) as {
          nextPath?: string;
          message?: string;
          error?: string;
          needsConfirmation?: boolean;
        } | null;

        if (!response.ok) {
          notifyNative("reportAuthError", result?.message ?? "Authentication failed.");
          return;
        }

        if (result?.needsConfirmation) {
          notifyNative("reportAuthConfirmation", result.message ?? "Check your inbox to confirm your account.");
          return;
        }

        window.location.assign(getNativeAuthDestination(result?.nextPath));
      } catch {
        notifyNative("reportAuthError", "Authentication failed. Please try again.");
      }
    };

    window.__foxiesDeckNativeTrack = (eventName) => {
      if (!/^[a-z0-9_]{1,64}$/.test(eventName)) return;
      trackAnalyticsEvent(eventName as Parameters<typeof trackAnalyticsEvent>[0], { source: "native" });
      sendTwaAnalyticsEvent(`fd_${eventName}`, { params: { source: "native" } });
    };

    return () => {
      delete window.__foxiesDeckNativeOpenIntent;
      delete window.__foxiesDeckNativeStartGoogleAuth;
      delete window.__foxiesDeckNativeSubmitEmailAuth;
      delete window.__foxiesDeckNativeTrack;
    };
  }, []);

  useEffect(() => {
    const bridge = window.FoxiesDeckNativeLoading;
    if (!bridge?.setEntryContext || !bridge.setEntryReady) return;
    if (hasSupabaseBrowserConfig() && !isSessionReady) return;
    if (user && !inventoryHydrated) return;

    const cardSummary = user
      ? joinedCards.slice(0, 18).map(({ inventory: cardState, card }) => ({
        id: card.id,
        term: card.term,
        translation: card.translation,
        tier: card.tier,
        status: cardState.status,
      }))
      : [];
    const profile = user?.profile;
    const points = profile
      ? (profile.aiPracticePoints ?? 0) +
        (profile.chestPoints ?? 0) +
        (profile.streakPoints ?? 0) +
        (profile.missionPoints ?? 0) +
        (profile.quizResultPoints ?? 0) +
        (profile.gamePoints ?? 0)
      : 0;

    bridge.setEntryContext(JSON.stringify({
      authenticated: Boolean(user),
      userId: user?.id ?? null,
      displayName: profile?.displayName ?? "",
      points,
      uiLocale: profile?.preferredUiLocale ?? locale,
      learningLanguage: profile?.preferredLanguageCode ?? locale,
      onboardingCompleted: profile?.onboardingCompleted ?? false,
      mobileTutorial: new URLSearchParams(window.location.search).get("mobileTutorial") === "1",
      cards: cardSummary,
    }));
    bridge.setEntryReady();
  }, [inventoryHydrated, isSessionReady, joinedCards, locale, user]);

  return null;
}
