"use client";

import { useEffect, useMemo } from "react";
import { usePathname } from "next/navigation";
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
import { useProgressStats } from "@/features/progress/progress-client";
import { useOptionalMobileDayStreakOverlay } from "@/app/components/mobile-day-streak-overlay-provider";
import { useMissionWaitingCount } from "@/features/missions/use-mission-waiting-count";
import { useLeaderboardData } from "@/features/leaderboard/use-leaderboard";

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
      openGoogleAuthUrl?: (url: string) => boolean;
      reportWebBridgeReady?: () => void;
      reportWebLandingReady?: () => void;
      setEntryContext?: (payload: string) => void;
      setEntryReady?: () => void;
    };
    __foxiesDeckNativeOpenIntent?: (
      intent: string,
      payload?: Record<string, unknown> | null,
    ) => void;
    __foxiesDeckNativeLandingReady?: boolean;
    __foxiesDeckNativeStartGoogleAuth?: (register: boolean, nextPath: string) => void;
    __foxiesDeckNativeSubmitEmailAuth?: (payload: string) => void;
    __foxiesDeckNativeTrack?: (eventName: string) => void;
    __foxiesDeckNativeApplySnapshot?: (serializedSnapshot: string) => void;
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
  const pathname = usePathname();
  const { user, isSessionReady } = useAuthSession();
  const inventory = useInventoryStore((state) => state.cards);
  const inventoryHydrated = useInventoryStore((state) => state.hydrated);
  const joinedCards = useMemo(() => joinInventoryCards(inventory), [inventory]);
  const { stats } = useProgressStats();
  const dayStreakOverlay = useOptionalMobileDayStreakOverlay();
  const waitingMissionCount = useMissionWaitingCount();
  const { data: leaderboardData, loading: leaderboardLoading } = useLeaderboardData({
    enabled: Boolean(user),
    refreshOnMount: true,
  });
  const applyNativeSnapshot = useInventoryStore((state) => state.applyNativeSnapshot);
  const loadCloudInventory = useInventoryStore((state) => state.loadCloudInventory);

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
        // Keep the native entry surface in front while Android hands the
        // OAuth URL to the system browser. Navigating the hidden WebView here
        // would replace the page that owns the PKCE/callback bridge and could
        // reveal the WebView intro before Google opens.
        const openedExternally = window.FoxiesDeckNativeEntry?.openGoogleAuthUrl?.(data.url) === true;
        if (!openedExternally) window.location.assign(data.url);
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
      if (eventName === "tutorial_completed") {
        trackAnalyticsEvent("tutorial_completed", { source: "native" }, { once: true });
        sendTwaAnalyticsEvent("fd_tutorial_complete", { once: true });
        return;
      }
      trackAnalyticsEvent(eventName as Parameters<typeof trackAnalyticsEvent>[0], { source: "native" });
      sendTwaAnalyticsEvent(`fd_${eventName}`, { params: { source: "native" } });
    };

    window.__foxiesDeckNativeApplySnapshot = (serializedSnapshot) => {
      try {
        const snapshot = JSON.parse(serializedSnapshot) as unknown;
        applyNativeSnapshot(snapshot);
        void loadCloudInventory();
      } catch {
        // Native snapshots are an optional accelerator; the normal cloud load remains authoritative.
      }
    };

    // Native may reveal the already-loaded WebView immediately after the
    // native surface is dismissed. Tell Android that the callback functions
    // above are installed before it flushes a queued auth/intent action.
    try {
      window.FoxiesDeckNativeEntry?.reportWebBridgeReady?.();
    } catch {
      // The native bridge is optional in ordinary browser sessions.
    }

    return () => {
      delete window.__foxiesDeckNativeOpenIntent;
      delete window.__foxiesDeckNativeStartGoogleAuth;
      delete window.__foxiesDeckNativeSubmitEmailAuth;
      delete window.__foxiesDeckNativeTrack;
      delete window.__foxiesDeckNativeApplySnapshot;
    };
  }, [applyNativeSnapshot, loadCloudInventory]);

  useEffect(() => {
    const bridge = window.FoxiesDeckNativeEntry;
    if (!bridge?.setEntryContext || !bridge.setEntryReady) return;
    if (hasSupabaseBrowserConfig() && !isSessionReady) return;
    if (user && !inventoryHydrated) return;

    const cardSummary = user
      ? joinedCards.slice(0, 100).map(({ inventory: cardState, card }) => ({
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
        (profile.gamePoints ?? 0) +
        (profile.gemPoints ?? 0)
      : 0;

    const selectedLanguage = profile?.preferredLanguageCode ?? locale;
    const selectedLanguageCards = joinedCards.filter(({ card }) => card.language === selectedLanguage);
    const activeCards = selectedLanguageCards.filter(({ inventory: cardState }) => cardState.status !== "learned");
    const learnedCards = selectedLanguageCards.filter(({ inventory: cardState }) => cardState.status === "learned");
    const workedCards = activeCards.filter(({ inventory: cardState }) => cardState.correctCount > 0);
    const isNativeEntryRoute = pathname === "/" || pathname === "/native-launch";
    const nativeSurfaceAllowed = isNativeEntryRoute && !Boolean(dayStreakOverlay?.isOpen);

    bridge.setEntryContext(JSON.stringify({
      authenticated: Boolean(user),
      userId: user?.id ?? null,
      displayName: profile?.displayName ?? "",
      points,
      uiLocale: profile?.preferredUiLocale ?? locale,
      learningLanguage: profile?.preferredLanguageCode ?? locale,
      themeId: profile?.theme ?? "default-dark",
      profilePictureIndex: profile?.profilePictureIndex ?? 0,
      onboardingCompleted: profile?.onboardingCompleted ?? false,
      mobileTutorial: new URLSearchParams(window.location.search).get("mobileTutorial") === "1",
      cards: cardSummary,
      rank: { icon: stats.rank.icon, label: stats.rank.id },
      rankIcon: stats.rank.icon,
      rankLabel: stats.rank.id,
      activeCount: activeCards.length,
      workedCount: workedCards.length,
      learnedCount: learnedCards.length,
      blueGems: profile?.blueGems ?? 0,
      greenGems: profile?.greenGems ?? 0,
      purpleGems: profile?.purpleGems ?? 0,
      medals: profile?.quizResultMedals ?? 0,
      currentStreak: dayStreakOverlay?.snapshot?.currentStreak ?? 0,
      leaderboardPosition: leaderboardData?.viewer.userId === user?.id
        ? leaderboardData?.viewer.position
        : null,
      streakPosition: leaderboardData?.viewer.userId === user?.id
        ? leaderboardData?.viewer.streakPosition
        : null,
      leaderboardLoading: Boolean(user) && leaderboardLoading,
      waitingMissionCount,
      nativeSurfaceAllowed,
    }));
    if (isNativeEntryRoute) bridge.setEntryReady();
    if (pathname === "/" && user && isSessionReady && inventoryHydrated) {
      try {
        bridge.reportWebLandingReady?.();
      } catch {
        // The native shell may be an older build without the handoff callback.
      }
    }
  }, [dayStreakOverlay?.isOpen, dayStreakOverlay?.snapshot?.currentStreak, inventoryHydrated, isSessionReady, joinedCards, leaderboardData, leaderboardLoading, locale, pathname, stats.rank.icon, stats.rank.id, user, waitingMissionCount]);

  return null;
}
