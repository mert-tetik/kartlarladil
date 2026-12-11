"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useLocale } from "@/i18n/locale-provider";
import { readLandingCardLanguage, subscribeLandingCardLanguageSync } from "@/app/components/landing-card-language";
import { useAuthSession } from "@/features/auth/auth-client";
import { isNativeLaunchDataReady } from "@/features/auth/native-launch-readiness";
import {
  completeNativeLoadingCards,
  getNativeLoadingDateKey,
  selectNativeLoadingDeckCards,
  selectNativeLoadingOfflineDeckCards,
} from "@/features/inventory/native-loading-cards";
import {
  getOrCreateNativeLoadingDailyDeckCards,
  readNativeLoadingDailyDeckCards,
} from "@/features/inventory/native-loading-daily-cache";
import { listOfflineInventorySnapshot } from "@/features/inventory/offline-card-storage";
import { getNativeLoadingStatuses, getNativeLoadingTitle } from "@/features/inventory/native-loading-copy";
import { useInventoryStore } from "@/features/inventory/inventory-store";
import { formatSuperWaterText, formatSuperWaterUppercaseText } from "@/lib/super-water";
import { markNativeStartupReady } from "@/lib/startup-idle-work";
import { hasNativeCapability, notifyNativeCapability } from "@/lib/native-capability-bridge";

declare global {
    interface Window {
    FoxiesDeckNativeLoading?: {
      setCards: (cardsJson: string) => void;
      setPreferences?: (learningLanguage: string, uiLocale: string) => void;
      logStage?: (stage: string) => void;
      setTitle?: (title: string) => void;
      setStatusTexts?: (statusesJson: string) => void;
      setBootstrapReady?: () => void;
      setLocalDataReady?: () => void;
      setEssentialDataReady?: () => void;
      setProfileDataReady?: () => void;
      setPerformanceDiagnosticsContext?: (enabled: boolean, ownerHash: string) => void;
      setWebNavigationTiming?: (payload: string) => void;
      getPerformanceDeviceInfo?: () => string;
      getPendingPerformanceSnapshots?: () => string;
      acknowledgePerformanceSnapshot?: (eventId: string) => void;
    };
  }
}

export function NativeLoadingCardsBridge() {
  const { locale } = useLocale();
  const localizedStatusTexts = useMemo(
    () => getNativeLoadingStatuses(locale).map((status) => formatSuperWaterText(locale, status)),
    [locale],
  );
  const { user, isSessionReady } = useAuthSession();
  const inventory = useInventoryStore((state) => state.cards);
  const inventoryHydrated = useInventoryStore((state) => state.hydrated);
  const ownerUserId = useInventoryStore((state) => state.ownerUserId);
  const learningLanguage = useSyncExternalStore(
    subscribeLandingCardLanguageSync,
    () => user?.profile.preferredLanguageCode ?? readLandingCardLanguage() ?? locale,
    () => user?.profile.preferredLanguageCode ?? locale,
  );

  useEffect(() => {
    if (!hasNativeCapability("loading")) return;

    const finiteTimingValue = (value: number | undefined) => (
      typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined
    );
    const frame = window.requestAnimationFrame(() => {
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const paints = performance.getEntriesByType("paint");
      const firstPaint = paints.find((entry) => entry.name === "first-paint");
      const firstContentfulPaint = paints.find((entry) => entry.name === "first-contentful-paint");
      if (!navigation) return;

      notifyNativeCapability("loading", "setWebNavigationTiming", JSON.stringify({
        request_start_ms: finiteTimingValue(navigation.requestStart),
        response_start_ms: finiteTimingValue(navigation.responseStart),
        response_end_ms: finiteTimingValue(navigation.responseEnd),
        dom_interactive_ms: finiteTimingValue(navigation.domInteractive),
        dom_content_loaded_ms: finiteTimingValue(navigation.domContentLoadedEventEnd),
        load_event_end_ms: finiteTimingValue(navigation.loadEventEnd),
        first_paint_ms: finiteTimingValue(firstPaint?.startTime),
        first_contentful_paint_ms: finiteTimingValue(firstContentfulPaint?.startTime),
        navigation_type: navigation.type,
      }));
    });

    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!hasNativeCapability("loading")) return;
    notifyNativeCapability("loading", "logStage", isSessionReady ? "session_ready" : "session_waiting");
    notifyNativeCapability("loading", "logStage", inventoryHydrated ? "inventory_hydrated" : "inventory_waiting");

    notifyNativeCapability("loading", "setPreferences", learningLanguage, locale);
    if (user?.id) notifyNativeCapability("loading", "setProfileDataReady");
    notifyNativeCapability("loading", "setTitle", formatSuperWaterUppercaseText(locale, getNativeLoadingTitle(locale)));
    notifyNativeCapability("loading", "setStatusTexts", JSON.stringify(localizedStatusTexts));
    const dateKey = getNativeLoadingDateKey();
    const cacheIdentity = {
      // Until Supabase confirms the current identity, only the guest cache is
      // eligible. A local account owner ID is not an authorization signal.
      profileId: isSessionReady ? user?.id ?? "guest" : "guest",
      learningLanguage,
      locale,
      dateKey,
    };
    const cachedDeckCards = readNativeLoadingDailyDeckCards(cacheIdentity);
    notifyNativeCapability("loading", "logStage", cachedDeckCards === null ? "cached_cards_absent" : "cached_cards_present");
    const sendDeckCards = (deckCards: ReturnType<typeof selectNativeLoadingDeckCards>) => {
      notifyNativeCapability("loading", "logStage", "cards_send_started");
      notifyNativeCapability("loading", "setCards", JSON.stringify(
        completeNativeLoadingCards(deckCards, learningLanguage, locale, dateKey),
      ));
    };
    if (cachedDeckCards !== null) sendDeckCards(cachedDeckCards);

    const localInventoryIsSafe = isSessionReady || ownerUserId === null;
    const localDeckCards = cachedDeckCards ?? selectNativeLoadingDeckCards(
      inventoryHydrated && localInventoryIsSafe ? inventory : [],
      learningLanguage,
      locale,
      dateKey,
      cacheIdentity.profileId,
    );
    if (cachedDeckCards === null) sendDeckCards(localDeckCards);

    const launchDataReady = isNativeLaunchDataReady({
      isSessionReady,
      userId: user?.id ?? null,
      inventoryHydrated,
      ownerUserId,
    });
    notifyNativeCapability("loading", "logStage", launchDataReady ? "launch_data_ready" : "launch_data_waiting");

    if (launchDataReady) {
      const dailyDeckCards = getOrCreateNativeLoadingDailyDeckCards(cacheIdentity, () =>
        selectNativeLoadingDeckCards(
          inventory,
          learningLanguage,
          locale,
          dateKey,
          cacheIdentity.profileId,
        ),
      );
      sendDeckCards(dailyDeckCards);
      markNativeStartupReady();
      notifyNativeCapability("loading", "setEssentialDataReady");
      return;
    }

    // Release the native loader from a local-safe snapshot immediately. The
    // authoritative account inventory continues to reconcile in the
    // background and never travels through this readiness signal.
    notifyNativeCapability("loading", "logStage", "local_data_ready");
    if (!notifyNativeCapability("loading", "setLocalDataReady")) {
      // Backward compatibility for older installed shells.
      notifyNativeCapability("loading", "setEssentialDataReady");
    }

    if (cachedDeckCards !== null) return;

    let cancelled = false;
    notifyNativeCapability("loading", "logStage", "offline_snapshot_started");
    void listOfflineInventorySnapshot(cacheIdentity.profileId)
      .catch(() => null)
      .then((offlineEntries) => {
        if (cancelled) return;
        notifyNativeCapability("loading", "logStage", "offline_snapshot_resolved");
        const offlineDeckCards = offlineEntries?.length
          ? selectNativeLoadingOfflineDeckCards(
            offlineEntries,
            learningLanguage,
            locale,
            dateKey,
            cacheIdentity.profileId,
          )
          : [];
        sendDeckCards(offlineDeckCards.length > 0
          ? offlineDeckCards
          : selectNativeLoadingDeckCards(
            inventory,
            learningLanguage,
            locale,
            dateKey,
            cacheIdentity.profileId,
          ));
      });

    return () => {
      cancelled = true;
    };
  }, [inventory, inventoryHydrated, isSessionReady, learningLanguage, locale, localizedStatusTexts, ownerUserId, user?.id]);

  return null;
}
