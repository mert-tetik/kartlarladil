"use client";

import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { GraduationCap, Info, Loader2, RotateCcw, Trash2, X } from "lucide-react";
import { LANGUAGES } from "@/data/languages";
import { TIERS, TIER_STYLES } from "@/data/tiers";
import { MissionIcon } from "@/components/mission-icon";
import { ScoreIcon } from "@/components/score-icon";
import { LanguageFlag } from "@/components/language-flag";
import { MobileLanguageBottomSheet } from "@/app/components/mobile-language-bottom-sheet";
import { MobileLandingInfoSheet } from "@/app/components/mobile-landing-info-sheet";
import { MobileRankInfoSheet } from "@/app/components/mobile-rank-info-sheet";
import { MobileLockedActionSheet } from "@/app/components/mobile-locked-action-sheet";
import { MobileLandingCardCenter } from "@/app/components/mobile-landing-card-center";
import { MobileGemDetailsSheet } from "@/app/components/mobile-gem-details-sheet";
import { MobileMedalDetailsSheet } from "@/app/components/mobile-medal-details-sheet";
import { LearnedReviewIntroDialog } from "@/app/components/learned-review-intro-dialog";
import { preloadDayStreakFrames } from "@/features/daily-streak/day-streak-opening-frames";
import { runAfterMobileAuthGatewayDismissed } from "@/features/auth/mobile-auth-gateway-visibility";
import { useOptionalMobileDayStreakOverlay } from "@/app/components/mobile-day-streak-overlay-provider";
import { useTheme } from "@/components/theme-provider";
import {
  readLandingCardLanguage,
  subscribeLandingCardLanguage,
  writeLandingCardLanguage,
} from "@/app/components/landing-card-language";
import { UpgradeDialog, type UpgradeDialogErrorCode } from "@/features/subscriptions/components/upgrade-dialog";
import { updateLanguagePreferenceAction } from "@/features/auth/actions";
import { useSubscription } from "@/features/subscriptions/subscription-client";
import { useAuthSession, useRequireAuthAction } from "@/features/auth/auth-client";
import { countInventoryCards, filterInventoryCards } from "@/features/inventory/inventory-selectors";
import { useInventoryStore } from "@/features/inventory/inventory-store";
import { useLocalCardStudyStore } from "@/features/inventory/local-card-study";
import { isInventorySnapshotSafeForSession } from "@/features/inventory/inventory-session-cache";
import { customCardRegistry } from "@/features/cards/custom-card-registry";
import { useVocabularyCatalogVersion } from "@/features/cards/use-vocabulary-catalog";
import { useProgressStats } from "@/features/progress/progress-client";
import { RANK_ICON_ASSETS } from "@/features/progress/rank-icons";
import { formatNumber, getLanguageDisplayName, getRankLabel } from "@/i18n/labels";
import { useLocale, useT } from "@/i18n/locale-provider";
import { canUseSuperWater, formatSuperWaterText } from "@/lib/super-water";
import { scheduleAfterStartupIdle } from "@/lib/startup-idle-work";
import { useDetectedLocale } from "@/i18n/use-detected-locale";
import { cn } from "@/lib/utils";
import type { CreateCardDirection } from "@/features/cards/create-card-schema";
import {
  resolveCardLanguageOnSiteLocaleChange,
  resolveMobileLandingLanguage,
} from "@/app/components/mobile-landing-language-guard";
import { useMissionWaitingCount } from "@/features/missions/use-mission-waiting-count";
import { MissionsPanel } from "@/features/missions/components/missions-panel";
import {
  TUTORIAL_CARD_LAYER_CLOSED_EVENT,
  TUTORIAL_CARD_LAYER_OPENED_EVENT,
  TUTORIAL_CARD_LAYER_REQUESTED_EVENT,
  type TutorialCardLayer,
  type TutorialCardLayerClosedDetail,
  type TutorialCardLayerOpenedDetail,
  type TutorialCardLayerRequestedDetail,
} from "@/features/tutorial/tutorial-card-session";
import { isTutorialVisibleState, useTutorialStore } from "@/features/tutorial/tutorial-store";
import {
  getMissionNavigationHref,
  parseLandingMissionAction,
  type MissionNavigationTarget,
} from "@/features/missions/mission-navigation";
import { useLeaderboardData } from "@/features/leaderboard/use-leaderboard";
import { useLeaderboardOverlay } from "@/features/leaderboard/components/leaderboard-overlay-provider";
import {
  NATIVE_ENTRY_INTENT_EVENT,
  type NativeEntryIntent,
} from "@/components/native-entry-bridge";

import { vibrate } from "@/lib/vibration";
import { beginNavigationIntent, isActiveNavigationIntent } from "@/lib/navigation-intent";
import { navigateWithRouteTransition } from "@/lib/route-transition";
import type {
  ActiveCardLimitDetails,
  InventoryCard,
  LanguageCode,
  LimitErrorCode,
  Tier,
  UserEntitlements,
} from "@/types/domain";
import type { GemType } from "@/features/gems/gem-types";
import { RewardMedalHud } from "@/features/progress/components/reward-medal-hud";
import { ScorePulse } from "@/features/progress/components/score-pulse";
import {
  preloadQuizCountSelectionFrames,
  preloadQuizPresentationSelectionImages,
} from "@/features/quiz/quiz-video-preload";

const MobileCardPodiumOverlay = lazy(() =>
  import("@/app/components/mobile-card-podium-overlay").then((module) => ({
    default: module.MobileCardPodiumOverlay,
  })),
);

const MobileCardSwipeOverlay = lazy(() => import("@/app/components/mobile-card-swipe-overlay").then((module) => ({ default: module.MobileCardSwipeOverlay })));
const MobileCustomCardSheet = lazy(() => import("@/app/components/mobile-custom-card-sheet").then((module) => ({ default: module.MobileCustomCardSheet })));
const MobileImageTextTranslateOverlay = lazy(() => import("@/app/components/mobile-image-text-translate-overlay").then((module) => ({ default: module.MobileImageTextTranslateOverlay })));
const MobileCardGroupSheet = lazy(() => import("@/app/components/mobile-card-group-sheet").then((module) => ({ default: module.MobileCardGroupSheet })));

function parseLandingLanguage(value: string | null): LanguageCode | null {
  return value && LANGUAGES.some((item) => item.code === value) ? (value as LanguageCode) : null;
}

function getValidLanguageOverride(value: unknown): LanguageCode | null {
  return typeof value === "string" ? parseLandingLanguage(value) : null;
}

function persistLandingCardLanguage(language: LanguageCode) {
  writeLandingCardLanguage(language, { notify: false });
  void updateLanguagePreferenceAction({
    field: "preferred_language_code",
    value: language,
  }).catch(() => undefined);
}

const MOBILE_TOP_ACTION_LABEL_CLASSNAME =
  "whitespace-nowrap text-left font-semibold leading-none text-action-review";
const EMPTY_INVENTORY_CARDS: InventoryCard[] = [];
const MOBILE_RANK_MIN_HEIGHT =
  "calc(clamp(1.5rem, calc(100dvh - 35rem), 20rem) + 4rem)";
const MOBILE_GEM_COUNTERS = [
  { type: "blue", src: "/gems/blue-gem.webp", alt: "Blue gems" },
  { type: "green", src: "/gems/green-gem.webp", alt: "Green gems" },
  { type: "purple", src: "/gems/purple-gem.webp", alt: "Purple gems" },
] as const;
const LANDING_EMPTY_ACTIONS_TEST_PARAM = "landing-empty-actions-test";
type LandingEmptyActionsTestVariant = "active" | "learned";
type NativeLandingHandoff = {
  cardCenter?: {
    open?: boolean;
    status?: "all" | "active" | "learned";
    scrollTop?: number;
  };
  overlay?: {
    type?: "custom-card" | "random-cards" | "card-groups" | "image-translate" | "card-podium";
    term?: string;
    targetLanguage?: unknown;
    direction?: unknown;
    expandedGroup?: string | null;
    cardId?: string | null;
  } | null;
};
type NativeCustomCardHandoff = {
  term: string;
  targetLanguage: LanguageCode;
  direction: CreateCardDirection;
};

export function MobileLandingDashboard() {
  const vocabularyCatalogVersion = useVocabularyCatalogVersion();
  const { mode: themeMode } = useTheme();
  const isTutorialVisible = useTutorialStore(isTutorialVisibleState);
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/native-launch") return;

    let cancelIdleWork: () => void = () => {};
    const cancelGatewayWait = runAfterMobileAuthGatewayDismissed(() => {
      cancelIdleWork = scheduleAfterStartupIdle(() => {
        preloadDayStreakFrames(themeMode);
        preloadQuizCountSelectionFrames();
        preloadQuizPresentationSelectionImages();
      });
    });

    return () => {
      cancelGatewayWait();
      cancelIdleWork();
    };
  }, [pathname, themeMode]);

  const router = useRouter();
  const searchParams = useSearchParams();
  const landingEmptyActionsTestParam = searchParams.get(LANDING_EMPTY_ACTIONS_TEST_PARAM);
  const isLandingEmptyActionsTest = ["1", "true", "active", "learned"].includes(
    landingEmptyActionsTestParam ?? "",
  );
  const landingEmptyActionsTestVariant: LandingEmptyActionsTestVariant =
    landingEmptyActionsTestParam === "learned" ? "learned" : "active";
  const { user, isSessionReady = true } = useAuthSession();
  const dayStreakOverlay = useOptionalMobileDayStreakOverlay();
  const dayStreakOpen = dayStreakOverlay?.isOpen ?? false;
  const dayStreakSnapshot = dayStreakOverlay?.snapshot ?? null;
  const openDayStreak = dayStreakOverlay?.openDayStreak ?? (() => undefined);
  const { stats } = useProgressStats();
  const { locale, setLocale } = useLocale();
  const detectedLocale = useDetectedLocale();
  const t = useT();
  const requireAuthAction = useRequireAuthAction();
  const { openLeaderboard } = useLeaderboardOverlay();
  const { entitlements, refreshEntitlements } = useSubscription();
  const persistedCards = useInventoryStore((state) => state.cards);
  const addCards = useInventoryStore((state) => state.addCards);
  const hydrated = useInventoryStore((state) => state.hydrated);
  const cloudEnabled = useInventoryStore((state) => state.cloudEnabled);
  const cloudLoading = useInventoryStore((state) => state.cloudLoading);
  const cloudLoadComplete = useInventoryStore((state) => state.cloudLoadComplete);
  const cloudError = useInventoryStore((state) => state.cloudError);
  const ownerUserId = useInventoryStore((state) => state.ownerUserId);
  const localStudyByCardId = useLocalCardStudyStore((state) => state.cards);
  const learnedReviewIntroSeen = useLocalCardStudyStore((state) => state.learnedReviewIntroSeen);
  const markLearnedReviewIntroSeen = useLocalCardStudyStore((state) => state.markLearnedReviewIntroSeen);
  const inventorySnapshotSafe = isInventorySnapshotSafeForSession({
    sessionReady: isSessionReady,
    userId: user?.id ?? null,
    ownerUserId,
    hasInventoryCards: persistedCards.length > 0,
  });
  const cards = inventorySnapshotSafe ? persistedCards : EMPTY_INVENTORY_CARDS;
  const waitingMissionCount = useMissionWaitingCount();
  const {
    data: leaderboardData,
    loading: leaderboardLoading,
  } = useLeaderboardData({
    enabled: Boolean(user),
    refreshOnMount: true,
  });
  const {
    data: medalLeaderboardData,
    loading: medalLeaderboardLoading,
  } = useLeaderboardData({
    enabled: Boolean(user),
    mode: "medals",
    refreshOnMount: true,
  });

  const defaultLanguage = useMemo<LanguageCode>(() => {
    const requestedLanguage = parseLandingLanguage(searchParams.get("language"));

    if (requestedLanguage) {
      return requestedLanguage;
    }

    const preferred = user?.profile.preferredLanguageCode;
    if (preferred && LANGUAGES.some((item) => item.code === preferred)) {
      return preferred;
    }
    if (LANGUAGES.some((item) => item.code === locale)) {
      return locale;
    }
    return "en";
  }, [searchParams, user?.profile.preferredLanguageCode, locale]);

  const [selectedLanguage, setSelectedLanguage] = useState<LanguageCode>(defaultLanguage);
  const [languageSheetOpen, setLanguageSheetOpen] = useState(false);
  const [infoSheetOpen, setInfoSheetOpen] = useState(false);
  const [rankInfoOpen, setRankInfoOpen] = useState(false);
  const [lockedSheet, setLockedSheet] = useState<"active" | "learned" | null>(
    isLandingEmptyActionsTest ? landingEmptyActionsTestVariant : null,
  );
  const [lastLockedSheetVariant, setLastLockedSheetVariant] = useState<"active" | "learned">(
    landingEmptyActionsTestVariant,
  );
  const lockedSheetAfterCloseActionRef = useRef<(() => void) | null>(null);
  const [showLanguageMatchDialog, setShowLanguageMatchDialog] = useState(false);
  const [showLearnedReviewUpgrade, setShowLearnedReviewUpgrade] = useState(false);
  const [showLearnedReviewIntro, setShowLearnedReviewIntro] = useState(false);
  const [cardLimitError, setCardLimitError] = useState<UpgradeDialogErrorCode | null>(null);
  const [activeCardLimitDetails, setActiveCardLimitDetails] = useState<ActiveCardLimitDetails | null>(null);
  const [missionsPanelOpen, setMissionsPanelOpen] = useState(false);
  const [pendingMissionNavigation, setPendingMissionNavigation] = useState<MissionNavigationTarget | null>(null);
  const [swipeDeckOpen, setSwipeDeckOpen] = useState(false);
  const [swipeDeckMounted, setSwipeDeckMounted] = useState(false);
  const [customCardOpen, setCustomCardOpen] = useState(false);
  const [customCardMounted, setCustomCardMounted] = useState(false);
  const [customCardHandoff, setCustomCardHandoff] = useState<NativeCustomCardHandoff | null>(null);
  const [imageTextTranslateOpen, setImageTextTranslateOpen] = useState(false);
  const [imageTextTranslateMounted, setImageTextTranslateMounted] = useState(false);
  const [groupCardOpen, setGroupCardOpen] = useState(false);
  const [groupCardMounted, setGroupCardMounted] = useState(false);
  const [groupCardHandoff, setGroupCardHandoff] = useState<string | null>(null);
  const [selectedGem, setSelectedGem] = useState<GemType | null>(null);
  const [selectedGemSourceRect, setSelectedGemSourceRect] = useState<DOMRect | null>(null);
  const [gemConversionPointsInFlight, setGemConversionPointsInFlight] = useState<Record<number, number>>({});
  const [mainPointsPulse, setMainPointsPulse] = useState(0);
  const [medalDetailsOpen, setMedalDetailsOpen] = useState(false);
  const [selectedMedalSourceRect, setSelectedMedalSourceRect] = useState<DOMRect | null>(null);
  const [cardCenterStatus, setCardCenterStatus] = useState<"all" | "active" | "learned">("all");
  const [cardCenterOpen, setCardCenterOpen] = useState(false);
  const [pendingCardPodiumId, setPendingCardPodiumId] = useState<string | null>(null);
  const [rankLayoutHeight, setRankLayoutHeight] = useState<number | null>(null);
  const rankRegionRef = useRef<HTMLDivElement>(null);
  const allowRequestedLanguageRef = useRef(parseLandingLanguage(searchParams.get("language")) !== null);
  const hasPendingStoredLandingLanguageRef = useRef(false);
  const consumedMissionActionRef = useRef<string | null>(null);
  const pendingLearnedReviewStartRef = useRef(false);
  const selectedLanguageRef = useRef(selectedLanguage);
  const tutorialCardSessionRef = useRef<{
    layer: TutorialCardLayer;
    language: LanguageCode;
  } | null>(null);

  const handleGemConversionFlightStart = useCallback((id: number, amount: number) => {
    setGemConversionPointsInFlight((current) => ({ ...current, [id]: amount }));
  }, []);
  const handleGemConversionFlightArrive = useCallback((id: number, amountAwarded: number) => {
    setGemConversionPointsInFlight((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      const remaining = Math.max(0, next[id] - amountAwarded);
      if (remaining === 0) delete next[id];
      else next[id] = remaining;
      return next;
    });
    setMainPointsPulse((current) => current + 1);
  }, []);
  const clearGemConversionFlight = useCallback((id: number) => {
    setGemConversionPointsInFlight((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  }, []);
  const pendingGemConversionPoints = Object.values(gemConversionPointsInFlight)
    .reduce((total, amount) => total + amount, 0);
  const displayedMainPoints = Math.max(0, stats.totalPoints - pendingGemConversionPoints);

  const showSeriesPositionLoading = Boolean(user) && leaderboardLoading;

  useEffect(() => {
    selectedLanguageRef.current = selectedLanguage;
  }, [selectedLanguage]);

  useEffect(() => {
    function handleLayerRequested(event: Event) {
      const detail = (event as CustomEvent<TutorialCardLayerRequestedDetail>).detail;
      if (!detail?.layer) return;

      if (detail.layer === "draw-cards") {
        setSwipeDeckMounted(true);
        setSwipeDeckOpen(true);
      } else if (detail.layer === "custom-card") {
        setCustomCardMounted(true);
        setCustomCardOpen(true);
      } else if (detail.layer === "card-groups") {
        setGroupCardMounted(true);
        setGroupCardOpen(true);
      }
    }

    function handleLayerOpened(event: Event) {
      const detail = (event as CustomEvent<TutorialCardLayerOpenedDetail>).detail;
      if (!detail?.layer) return;

      tutorialCardSessionRef.current = {
        layer: detail.layer,
        language: selectedLanguageRef.current,
      };
    }

    function handleLayerClosed(event: Event) {
      const detail = (event as CustomEvent<TutorialCardLayerClosedDetail>).detail;
      const session = tutorialCardSessionRef.current;
      if (!detail?.layer || !session || session.layer !== detail.layer) return;

      tutorialCardSessionRef.current = null;
      const currentCards = useInventoryStore.getState().cards;
      const learningCardCount = countInventoryCards({
        cards: currentCards,
        language: session.language,
        status: "active",
      });
      const starterCardsNeeded = Math.max(0, 3 - learningCardCount);
      if (starterCardsNeeded === 0) return;

      void import("@/data/cards").then(({ VOCABULARY_CARDS }) => {
        const latestCards = useInventoryStore.getState().cards;
        const latestStarterCardsNeeded = Math.max(0, 3 - countInventoryCards({
          cards: latestCards,
          language: session.language,
          status: "active",
        }));
        const existingIds = new Set(latestCards.map((card) => card.cardId));
        const availableStarterCards = VOCABULARY_CARDS
          .filter((card) => card.language === session.language && card.tier === "A1")
          .filter((card) => !existingIds.has(card.id) && !existingIds.has(card.sourceKey));
        const starterCardsToAdd = Math.min(latestStarterCardsNeeded, availableStarterCards.length);

        // Choose a random subset without replacement instead of always taking
        // the first A1 entries in catalog order.
        for (let index = 0; index < starterCardsToAdd; index++) {
          const randomIndex = index + Math.floor(Math.random() * (availableStarterCards.length - index));
          [availableStarterCards[index], availableStarterCards[randomIndex]] = [
            availableStarterCards[randomIndex],
            availableStarterCards[index],
          ];
        }

        const automaticCardIds = availableStarterCards
          .slice(0, starterCardsToAdd)
          .map((card) => card.sourceKey);
        if (automaticCardIds.length > 0) void addCards(automaticCardIds).catch(() => undefined);
      }).catch(() => undefined);
    }

    window.addEventListener(TUTORIAL_CARD_LAYER_REQUESTED_EVENT, handleLayerRequested);
    window.addEventListener(TUTORIAL_CARD_LAYER_OPENED_EVENT, handleLayerOpened);
    window.addEventListener(TUTORIAL_CARD_LAYER_CLOSED_EVENT, handleLayerClosed);
    return () => {
      window.removeEventListener(TUTORIAL_CARD_LAYER_REQUESTED_EVENT, handleLayerRequested);
      window.removeEventListener(TUTORIAL_CARD_LAYER_OPENED_EVENT, handleLayerOpened);
      window.removeEventListener(TUTORIAL_CARD_LAYER_CLOSED_EVENT, handleLayerClosed);
    };
  }, [addCards]);

  const handleNativeEntryIntent = useEffectEvent((detail: NativeEntryIntent) => {
    const language = getValidLanguageOverride(detail.payload?.language);
    const handoff = detail.payload?.nativeHandoff as NativeLandingHandoff | undefined;
    const handoffCardCenter = handoff?.cardCenter;
    const handoffScrollTop = typeof handoffCardCenter?.scrollTop === "number"
      && Number.isFinite(handoffCardCenter.scrollTop)
      ? handoffCardCenter.scrollTop
      : undefined;
    const restoreCardCenter = () => {
      if (!handoffCardCenter?.open) return;
      const status = handoffCardCenter.status === "learned"
        ? "learned"
        : handoffCardCenter.status === "all"
          ? "all"
          : "active";
      openCardCenter(status, handoffScrollTop);
    };

    switch (detail.intent) {
      case "openLeaderboard":
        requireAuthAction(() => navigateWithRouteTransition(() => router.push("/leaderboard")), { nextPath: "/leaderboard" });
        break;
      case "openMissions":
        requireAuthAction(() => setMissionsPanelOpen(true), { nextPath: "/missions" });
        break;
      case "openDayStreak":
        requireAuthAction(() => navigateWithRouteTransition(() => router.push("/daily-streak")), { nextPath: "/daily-streak" });
        break;
      case "openStreakLeaderboard":
        requireAuthAction(() => navigateWithRouteTransition(() => router.push("/leaderboard?mode=streaks")), { nextPath: "/leaderboard?mode=streaks" });
        break;
      case "openRankInfo":
        setRankInfoOpen(true);
        break;
      case "openLanguageSelector":
        setLanguageSheetOpen(true);
        break;
      case "openGemDetails": {
        const gem = detail.payload?.gem;
        if (gem === "blue" || gem === "green" || gem === "purple") {
          const gemIndex = gem === "blue" ? 0 : gem === "green" ? 1 : 2;
          const source = document.querySelectorAll<HTMLElement>("[data-mobile-gem-counters] > button")[gemIndex];
          setSelectedGemSourceRect(source?.getBoundingClientRect() ?? null);
          setSelectedGem(gem);
        }
        break;
      }
      case "openMedalDetails":
        setSelectedMedalSourceRect(document.querySelectorAll<HTMLElement>("[data-mobile-gem-counters] > button")[3]?.getBoundingClientRect() ?? null);
        setMedalDetailsOpen(true);
        break;
      case "openLearn":
        handleStartLearning(language ?? undefined);
        break;
      case "openLearnedReview":
        handleRepeatLearned();
        break;
      case "openAsk": {
        const askLanguage = typeof detail.payload?.language === "string" ? detail.payload.language : language;
        const askTerm = typeof detail.payload?.term === "string" ? detail.payload.term : "";
        const askPath = `/ask/${encodeURIComponent(askLanguage ?? "en")}${askTerm ? `?term=${encodeURIComponent(askTerm)}` : ""}`;
        requireAuthAction(() => navigateWithRouteTransition(() => router.push(askPath)), { nextPath: askPath });
        break;
      }
      case "openRandomCards":
        restoreCardCenter();
        handleDrawCards(language ?? undefined);
        break;
      case "openCustomCards": {
        const overlay = handoff?.overlay;
        const targetLanguage = getValidLanguageOverride(overlay?.targetLanguage) ?? language ?? selectedLanguage;
        const direction: CreateCardDirection = overlay?.direction === "native-to-learning"
          ? "native-to-learning"
          : "learning-to-native";
        setCustomCardHandoff({
          term: typeof overlay?.term === "string" ? overlay.term : "",
          targetLanguage,
          direction,
        });
        restoreCardCenter();
        // The custom sheet's target language is independent from the landing
        // card language. Reopen the sheet without changing the landing filter.
        handleCreateCard();
        break;
      }
      case "openCardGroups":
        setGroupCardHandoff(typeof handoff?.overlay?.expandedGroup === "string" ? handoff.overlay.expandedGroup : null);
        restoreCardCenter();
        handleOpenCardGroups(language ?? undefined);
        break;
      case "openCardCenter":
        openCardCenter(
          handoffCardCenter?.status === "learned" || detail.payload?.status === "learned"
            ? "learned"
            : handoffCardCenter?.status === "all" || detail.payload?.status === "all"
              ? "all"
              : "active",
          handoffScrollTop,
        );
        break;
      case "openCardPodium":
        setPendingCardPodiumId(
          typeof handoff?.overlay?.cardId === "string"
            ? handoff.overlay.cardId
            : typeof detail.payload?.cardId === "string" ? detail.payload.cardId : null,
        );
        openCardCenter(
          handoffCardCenter?.status === "learned" || detail.payload?.status === "learned" ? "learned" : "active",
          handoffScrollTop,
        );
        break;
      case "openPricing":
        navigateWithRouteTransition(() => router.push("/pricing"));
        break;
      case "openSubscriptionDetails":
        navigateWithRouteTransition(() => router.push("/account/subscription"));
        break;
      case "openImageTranslate":
        handleOpenImageTranslate();
        break;
      case "openThemePicker":
        window.dispatchEvent(new Event("foxiesdeck:native-open-theme"));
        break;
      case "openLocaleSelector":
        window.dispatchEvent(new Event("foxiesdeck:native-open-locale"));
        break;
      case "openAccountMenu":
        window.dispatchEvent(new Event("foxiesdeck:native-open-account"));
        break;
      case "navigate": {
        const path = detail.payload?.path;
        if (typeof path === "string" && ["/", "/games", "/ai-practice", "/ask", "/pricing"].includes(path)) {
          navigateWithRouteTransition(() => router.push(path));
        }
        break;
      }
      case "openResetPassword":
        navigateWithRouteTransition(() => router.push("/reset-password"));
        break;
      case "openTerms":
        navigateWithRouteTransition(() => router.push("/terms"));
        break;
      case "openPrivacy":
        navigateWithRouteTransition(() => router.push("/privacy"));
        break;
      default:
        break;
    }
  });

  useEffect(() => {
    function handleNativeIntent(event: Event) {
      const detail = (event as CustomEvent<NativeEntryIntent>).detail;
      if (!detail?.intent) return;
      handleNativeEntryIntent(detail);
    }

    window.addEventListener(NATIVE_ENTRY_INTENT_EVENT, handleNativeIntent);
    window.__foxiesDeckNativeLandingReady = true;
    window.dispatchEvent(new Event("foxiesdeck:landing-dashboard-mounted"));
    return () => {
      window.__foxiesDeckNativeLandingReady = false;
      window.__foxiesDeckNativeLandingDataReady = false;
      window.removeEventListener(NATIVE_ENTRY_INTENT_EVENT, handleNativeIntent);
    };
  }, []);

  useEffect(() => {
    if (!isSessionReady || !hydrated || !inventorySnapshotSafe) {
      window.__foxiesDeckNativeLandingDataReady = false;
      return;
    }
    window.__foxiesDeckNativeLandingDataReady = true;
    window.dispatchEvent(new Event("foxiesdeck:landing-local-data-ready"));
  }, [hydrated, inventorySnapshotSafe, isSessionReady]);

  useEffect(() => {
    router.prefetch("/create-card");
  }, [router]);

  useEffect(() => {
    if (!user || !hydrated) {
      return;
    }

    // The learning buttons use an action handler instead of a Link because
    // they also enforce card-count and entitlement rules. Prefetch both
    // destinations while the landing dashboard is idle so that the server
    // route request is already warm when the user taps either action.
    router.prefetch(`/learn?mode=active&language=${encodeURIComponent(selectedLanguage)}`);
    router.prefetch(`/learn?mode=learned&language=${encodeURIComponent(selectedLanguage)}`);
  }, [hydrated, router, selectedLanguage, user]);

  useEffect(() => {
    // Browser storage is intentionally read after hydration. Reading it while
    // initializing state can make the first client render differ from SSR.
    const stored = readLandingCardLanguage();
    if (!allowRequestedLanguageRef.current && stored) {
      hasPendingStoredLandingLanguageRef.current = true;
      setSelectedLanguage(stored);
    } else if (!allowRequestedLanguageRef.current) {
      // Seed the local source of truth once when this device has no card-language preference yet.
      writeLandingCardLanguage(selectedLanguageRef.current, { notify: false });
    }

    return subscribeLandingCardLanguage(() => {
      const nextStoredLanguage = readLandingCardLanguage();

      if (!nextStoredLanguage) {
        return;
      }

      allowRequestedLanguageRef.current = false;
      setSelectedLanguage(nextStoredLanguage);
    });
  }, []);

  useEffect(() => {
    if (allowRequestedLanguageRef.current) {
      return;
    }

    // Let the post-hydration storage restore win over automatic locale syncing.
    if (hasPendingStoredLandingLanguageRef.current) {
      hasPendingStoredLandingLanguageRef.current = false;
      return;
    }

    if (selectedLanguage !== locale) {
      return;
    }

    const nextLanguage = resolveCardLanguageOnSiteLocaleChange(
      selectedLanguage,
      locale,
      detectedLocale,
    );

    if (nextLanguage === selectedLanguage) {
      return;
    }

    persistLandingCardLanguage(nextLanguage);
    const timeoutId = window.setTimeout(() => {
      setSelectedLanguage(nextLanguage);
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [locale, selectedLanguage, detectedLocale]);

  useEffect(() => {
    const requestedLanguage = parseLandingLanguage(searchParams.get("language"));
    let timeoutId: number | undefined;

    if (requestedLanguage) {
      allowRequestedLanguageRef.current = true;
      persistLandingCardLanguage(requestedLanguage);
      timeoutId = window.setTimeout(() => {
        setSelectedLanguage(requestedLanguage);
      }, 0);
    }

    return () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [searchParams, pathname, router]);

  const languageStats = useMemo(
    () =>
      LANGUAGES.map((item) => ({
        ...item,
        count: countInventoryCards({
          cards,
          language: item.code,
          status: "all",
        }),
      })),
    [cards],
  );

  const activeForLanguage = useMemo(
    () => vocabularyCatalogVersion > 0
      ? filterInventoryCards({
        cards,
        language: selectedLanguage,
        status: "active",
      })
      : [],
    [cards, selectedLanguage, vocabularyCatalogVersion],
  );

  const learnedForLanguage = useMemo(
    () => vocabularyCatalogVersion > 0
      ? filterInventoryCards({
        cards,
        language: selectedLanguage,
        status: "learned",
      })
      : [],
    [cards, selectedLanguage, vocabularyCatalogVersion],
  );

  const activeCount = countInventoryCards({ cards, language: selectedLanguage, status: "active" });
  const workedCount = countInventoryCards({ cards, language: selectedLanguage, status: "active", onlyWorked: true });
  const learnedCount = countInventoryCards({ cards, language: selectedLanguage, status: "learned" });
  const inventoryCountsPending = !hydrated || !inventorySnapshotSafe || Boolean(
    user &&
    cards.length === 0 &&
    (!cloudEnabled || cloudLoading || !cloudLoadComplete || Boolean(cloudError)),
  );
  const hasLandingLayerOpen =
    languageSheetOpen ||
    infoSheetOpen ||
    rankInfoOpen ||
    lockedSheet !== null ||
    showLanguageMatchDialog ||
    showLearnedReviewUpgrade ||
    cardLimitError !== null ||
    missionsPanelOpen ||
    swipeDeckOpen ||
    customCardOpen ||
    imageTextTranslateOpen ||
    groupCardOpen ||
    selectedGem !== null ||
    medalDetailsOpen ||
    dayStreakOpen;
  const leaderboardViewer = leaderboardData?.viewer;
  const leaderboardPosition =
    leaderboardViewer && leaderboardViewer.userId === user?.id ? leaderboardViewer.position : null;
  const leaderboardButtonLabel = leaderboardPosition
    ? t("home.mobile.leaderboardBadge", {
        position: formatNumber(locale, leaderboardPosition),
      })
    : "";
  const leaderboardButtonLabelClassName =
    leaderboardButtonLabel.length > 14
      ? "text-[0.58rem]"
      : leaderboardButtonLabel.length > 11
        ? "text-[0.66rem]"
        : "text-[0.72rem]";

  function handleDrawCards(languageOverride?: LanguageCode) {
    vibrate("tap");
    const requestedLanguage = getValidLanguageOverride(languageOverride);
    if (requestedLanguage && requestedLanguage !== selectedLanguage) {
      persistLandingCardLanguage(requestedLanguage);
      setSelectedLanguage(requestedLanguage);
    }
    requireAuthAction(() => {
      setSwipeDeckMounted(true);
      setSwipeDeckOpen(true);
    }, { nextPath: "/" });
  }

  function handleCreateCard(languageOverride?: LanguageCode) {
    vibrate("tap");
    const requestedLanguage = getValidLanguageOverride(languageOverride);
    if (requestedLanguage && requestedLanguage !== selectedLanguage) {
      persistLandingCardLanguage(requestedLanguage);
      setSelectedLanguage(requestedLanguage);
    }
    requireAuthAction(() => {
      setCustomCardMounted(true);
      setCustomCardOpen(true);
    }, { nextPath: "/" });
  }

  function handleOpenImageTranslate() {
    vibrate("tap");
    requireAuthAction(() => {
      setImageTextTranslateMounted(true);
      setImageTextTranslateOpen(true);
    }, { nextPath: "/" });
  }

  function handleOpenCardGroups(languageOverride?: LanguageCode) {
    vibrate("tap");
    const requestedLanguage = getValidLanguageOverride(languageOverride);
    if (requestedLanguage && requestedLanguage !== selectedLanguage) {
      persistLandingCardLanguage(requestedLanguage);
      setSelectedLanguage(requestedLanguage);
    }
    requireAuthAction(() => {
      setGroupCardMounted(true);
      setGroupCardOpen(true);
    }, { nextPath: "/" });
  }

  function closeLockedSheetThen(action: () => void) {
    lockedSheetAfterCloseActionRef.current = action;
    setLockedSheet(null);
  }

  function handleLockedSheetExited() {
    const action = lockedSheetAfterCloseActionRef.current;
    lockedSheetAfterCloseActionRef.current = null;
    action?.();
  }

  function openLockedSheet(variant: "active" | "learned") {
    setLastLockedSheetVariant(variant);
    setLockedSheet(variant);
  }

  function handleLockedSheetDraw() {
    closeLockedSheetThen(handleDrawCards);
  }

  function handleLockedSheetCreate() {
    closeLockedSheetThen(handleCreateCard);
  }

  function handleLockedSheetGroups() {
    closeLockedSheetThen(handleOpenCardGroups);
  }

  function handleLockedSheetStartLearning() {
    if (activeCount === 0) return;
    closeLockedSheetThen(handleStartLearning);
  }

  function handleStartLearning(languageOverride?: LanguageCode) {
    vibrate("tap");
    const requestedLanguage = getValidLanguageOverride(languageOverride);
    const safeLearningLanguage = requestedLanguage ?? selectedLanguage;
    const learningCardCount = requestedLanguage
      ? countInventoryCards({ cards, language: safeLearningLanguage, status: "active" })
      : activeCount;

    if (requestedLanguage && requestedLanguage !== selectedLanguage) {
      persistLandingCardLanguage(requestedLanguage);
      setSelectedLanguage(requestedLanguage);
    }

    if (learningCardCount === 0) {
      openLockedSheet("active");
      return;
    }
    const nextPath = `/learn?mode=active&language=${encodeURIComponent(safeLearningLanguage)}`;
    const navigationIntent = beginNavigationIntent();
    requireAuthAction(() => {
      if (!isActiveNavigationIntent(navigationIntent)) return;
      // The quiz pool pulls in the large vocabulary catalog and worker. Keep
      // that work off the landing cold-start path; start it only after the
      // user explicitly chooses to begin learning, in parallel with routing.
      void import("@/features/quiz/quiz-pool-preparation").then(({ prepareQuizPool }) =>
        prepareQuizPool({
          ownerScope: user?.id ?? "guest",
          cards,
          studyByCardId: localStudyByCardId,
          customCards: customCardRegistry.list(),
          language: safeLearningLanguage,
          mode: "active",
          locale,
          normalQuestionType: null,
          bonusAfterEachNormalQuestion: false,
        }),
      ).catch(() => undefined);
      navigateWithRouteTransition(() => router.push(nextPath));
    }, { nextPath });
  }

  function handleRepeatLearned() {
    vibrate("tap");
    if (!learnedReviewIntroSeen) {
      markLearnedReviewIntroSeen();
      setShowLearnedReviewIntro(true);
      return;
    }

    if (learnedCount === 0) {
      openLockedSheet("learned");
      return;
    }

    startLearnedReview();
  }

  function handleStartLearnedReview() {
    pendingLearnedReviewStartRef.current = true;
    setShowLearnedReviewIntro(false);
  }

  function handleLearnedReviewIntroExited() {
    if (!pendingLearnedReviewStartRef.current) return;
    pendingLearnedReviewStartRef.current = false;
    startLearnedReview();
  }

  function startLearnedReview() {
    const nextPath = `/learn?mode=learned&language=${encodeURIComponent(selectedLanguage)}`;
    const navigationIntent = beginNavigationIntent();
    requireAuthAction(() => {
      if (entitlements) {
        continueLearnedReviewAccess(nextPath, navigationIntent, entitlements);
        return;
      }

      // A first-ever load has no local snapshot yet. In that case only this
      // genuinely unknown entitlement check is allowed to delay navigation.
      void verifyLearnedReviewAccess(nextPath, navigationIntent);
    }, { nextPath });
  }

  function handleMissionNavigate(target: MissionNavigationTarget) {
    router.prefetch(getMissionNavigationHref(target, true));
    setPendingMissionNavigation(target);
    setMissionsPanelOpen(false);
  }

  function handleMissionPanelExited() {
    if (!pendingMissionNavigation) return;

    const target = pendingMissionNavigation;
    setPendingMissionNavigation(null);
    navigateWithRouteTransition(() => router.push(getMissionNavigationHref(target, true)));
  }

  const runLandingMissionAction = useEffectEvent((action: NonNullable<ReturnType<typeof parseLandingMissionAction>>, actionLanguage: LanguageCode | null) => {
    const language = actionLanguage ?? selectedLanguage;
    if (action === "draw-cards") {
      handleDrawCards(language);
    } else if (action === "create-card") {
      handleCreateCard(language);
    } else if (action === "card-groups") {
      handleOpenCardGroups(language);
    } else {
      handleStartLearning(language);
    }
  });

  useEffect(() => {
    const action = parseLandingMissionAction(searchParams.get("mission-action"));
    const actionLanguage = parseLandingLanguage(searchParams.get("language"));

    if (!action || !user || !hydrated) return;

    const actionKey = `${action}:${actionLanguage ?? ""}`;
    if (consumedMissionActionRef.current === actionKey) return;
    consumedMissionActionRef.current = actionKey;

    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("mission-action");
    window.history.replaceState(window.history.state, "", `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);

    const timerId = window.setTimeout(() => {
      runLandingMissionAction(action, actionLanguage);
    }, 0);

    return () => window.clearTimeout(timerId);
  }, [hydrated, searchParams, selectedLanguage, user]);

  async function verifyLearnedReviewAccess(nextPath: string, navigationIntent: number) {
    const verifiedEntitlements = await refreshEntitlements();
    continueLearnedReviewAccess(nextPath, navigationIntent, verifiedEntitlements);
  }

  function continueLearnedReviewAccess(
    nextPath: string,
    navigationIntent: number,
    resolvedEntitlements: UserEntitlements | null,
  ) {

    if (!isActiveNavigationIntent(navigationIntent)) {
      return;
    }

    if ((resolvedEntitlements?.effectivePlan ?? "free") === "free") {
      setShowLearnedReviewUpgrade(true);
      return;
    }

    navigateWithRouteTransition(() => router.push(nextPath));
  }

  function handleSelectLanguage(language: LanguageCode) {
    vibrate("tap");
    allowRequestedLanguageRef.current = false;

    if (language === locale) {
      setShowLanguageMatchDialog(true);
      return;
    }

    const resolved = resolveMobileLandingLanguage(language, locale, detectedLocale);
    const nextCardLanguage = resolved.cardLanguage;

    persistLandingCardLanguage(nextCardLanguage);

    if (resolved.siteLocale !== locale) {
      setLocale(resolved.siteLocale);
      void updateLanguagePreferenceAction({
        field: "preferred_ui_locale",
        value: resolved.siteLocale,
      }).catch(() => undefined);
    }

    setSelectedLanguage(nextCardLanguage);
  }

  function openCardCenter(status: "all" | "active" | "learned", handoffScrollTop?: number) {
    setCardCenterStatus(status);
    handleCardCenterOpenChange(true, handoffScrollTop);
  }

  function handleCardCenterOpenChange(nextOpen: boolean, handoffScrollTop?: number) {
    vibrate("tap");
    const commitOpenState = () => {
      setRankLayoutHeight(nextOpen ? rankRegionRef.current?.getBoundingClientRect().height ?? null : null);
      setCardCenterOpen(nextOpen);

      window.requestAnimationFrame(() => {
        const scrollContainer = document.querySelector<HTMLElement>("[data-mobile-landing-dashboard]");
        const cardCenter = scrollContainer?.querySelector<HTMLElement>("[data-mobile-card-center]");
        const targetTop = nextOpen && typeof handoffScrollTop === "number"
          ? Math.max(0, handoffScrollTop)
          : nextOpen && cardCenter
            ? cardCenter.offsetTop
            : 0;

        scrollContainer?.scrollTo({
          top: targetTop,
          behavior: nextOpen && typeof handoffScrollTop === "number" ? "auto" : "smooth",
        });
      });
    };

    if (nextOpen && vocabularyCatalogVersion === 0) {
      void import("@/data/cards").then(commitOpenState).catch((error: unknown) => {
        console.error("[FoxiesDeck local] Card catalog could not be loaded for the inventory view.", error);
      });
      return;
    }

    commitOpenState();
  }

  function handleCardLimitReached(errorCode: LimitErrorCode, details?: ActiveCardLimitDetails) {
    setCardLimitError(errorCode);
    setActiveCardLimitDetails(details ?? null);
  }

  return (
    <section
      data-mobile-landing-dashboard
      data-tutorial-scroll-locked={isTutorialVisible ? "true" : undefined}
      className={cn(
        "relative flex h-[calc(100dvh-var(--app-header-height)-var(--mobile-nav-bar-height))] touch-pan-y flex-col overscroll-contain bg-background px-4 py-1 lg:hidden",
        cardCenterOpen && !isTutorialVisible ? "overflow-y-auto" : "overflow-y-hidden",
      )}
    >
      {/* Leaderboard badge */}
      <button
        type="button"
        onClick={() => {
          vibrate("tap");
          const navigationIntent = beginNavigationIntent();
          requireAuthAction(() => {
            if (!isActiveNavigationIntent(navigationIntent)) return;
            openLeaderboard();
          }, { nextPath: "/leaderboard" });
        }}
        className="absolute left-2 top-2 z-50 inline-flex h-[2.45rem] w-[2.45rem] touch-manipulation items-center justify-center text-white transition-transform active:scale-[0.98]"
        aria-label={t("leaderboard.open")}
        data-tutorial-target="leaderboard"
      >
        <Image
          src="/leaderboard-icon-v20261006-2.webp"
          alt=""
          aria-hidden="true"
          width={31}
          height={31}
          className="h-[34px] w-auto object-contain"
        />
        {leaderboardButtonLabel ? (
          <span
            className={cn(
              "absolute -bottom-3 left-[0.2rem] translate-y-[5px] origin-bottom-left -rotate-12 inline-flex whitespace-nowrap bg-gradient-to-r from-[#FDF4A5] to-[#F5AC27] bg-clip-text px-0.5 py-px !text-transparent",
              MOBILE_TOP_ACTION_LABEL_CLASSNAME,
              leaderboardButtonLabelClassName,
              canUseSuperWater(locale) && "font-super-water",
            )}
          >
            {formatSuperWaterText(locale, leaderboardButtonLabel)}
          </span>
        ) : null}
      </button>

      <div
        className="absolute left-2 top-[4.75rem] z-40 flex flex-col items-center gap-2"
        aria-label="Gem counters"
        data-mobile-gem-counters
        data-route-transition-surface
      >
        {MOBILE_GEM_COUNTERS.map((gem) => (
          <button
            key={gem.src}
            type="button"
            onClick={(event) => {
              setSelectedGemSourceRect(event.currentTarget.getBoundingClientRect());
              setSelectedGem(gem.type);
            }}
            className="flex h-7 items-center justify-center gap-0.5 rounded-md px-0.5 transition-transform active:scale-95"
            aria-label={gem.alt}
          >
            <Image
              src={gem.src}
              alt={gem.alt}
              width={28}
              height={28}
              className="size-7 object-contain"
            />
            <span
              className={cn(
                "text-sm font-bold leading-none text-white",
                canUseSuperWater(locale) && "font-super-water",
              )}
            >
              {formatSuperWaterText(locale, String(gem.type === "blue" ? user?.profile.blueGems ?? 0 : gem.type === "green" ? user?.profile.greenGems ?? 0 : user?.profile.purpleGems ?? 0))}
            </span>
          </button>
        ))}
        <button
          type="button"
          onClick={(event) => {
            vibrate("tap");
            setSelectedMedalSourceRect(event.currentTarget.getBoundingClientRect());
            setMedalDetailsOpen(true);
          }}
          className="flex h-7 items-center justify-center rounded-md px-0.5 transition-transform active:scale-95"
          aria-label={t("medals.name")}
        >
          <RewardMedalHud
            size="large"
            showBackground={false}
            superWater={canUseSuperWater(locale)}
            className="h-7 gap-0.5 rounded-md px-0.5 py-0 text-sm"
          />
        </button>
      </div>

      {/* Missions action */}
      <button
        type="button"
        onClick={() => {
          vibrate("tap");
          const navigationIntent = beginNavigationIntent();
          requireAuthAction(() => {
            if (typeof window !== "undefined" && window.innerWidth >= 1024) {
              if (!isActiveNavigationIntent(navigationIntent)) return;
              navigateWithRouteTransition(() => router.push("/missions"));
              return;
            }
            setMissionsPanelOpen(true);
          }, { nextPath: "/missions" });
        }}
        className="absolute right-2 top-2 z-40 inline-flex h-[2.45rem] touch-manipulation items-center gap-2 text-white transition-transform active:scale-[0.98]"
        aria-label={t("home.mobile.missions")}
      >
        <span className="relative inline-flex h-[2.45rem] w-[2.45rem] shrink-0 items-center justify-center" data-mobile-missions-icon>
          <MissionIcon size={31} className="h-[2rem] w-auto drop-shadow-[0_4px_10px_rgba(0,0,0,0.16)]" />
          {waitingMissionCount > 0 ? (
            <span
              className={cn(
                "absolute -left-2 -bottom-1 z-10 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white shadow-[0_6px_16px_rgba(239,68,68,0.32)] animate-mission-badge-pulse",
                canUseSuperWater(locale) && "font-super-water",
              )}
            >
              {formatSuperWaterText(locale, waitingMissionCount > 9 ? "9+" : String(waitingMissionCount))}
            </span>
          ) : null}
        </span>
      </button>

      {/* Daily streak action */}
      <button
        type="button"
        onPointerEnter={() => {
          preloadDayStreakFrames(themeMode);
        }}
        onFocus={() => {
          preloadDayStreakFrames(themeMode);
        }}
        onClick={() => {
          vibrate("tap");
          requireAuthAction(() => {
            openDayStreak();
          }, { nextPath: "/" });
        }}
        className="absolute right-2 top-[4.25rem] z-40 inline-flex size-[2.45rem] touch-manipulation items-center justify-center text-white transition-transform active:scale-[0.98]"
        aria-label={t("dayStreak.title")}
        data-mobile-day-streak-action
        data-route-transition-surface
      >
        <Image
          src="/day-streak/day-streak-icon-v20261006.webp"
          alt=""
          aria-hidden="true"
          width={256}
          height={256}
          className="size-[2.45rem] object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.16)]"
        />
        <span
          data-mobile-day-streak-count
          className={cn(
            "absolute -bottom-2 right-[calc(100%-0.5rem)] z-10 inline-flex min-w-max items-center justify-end gap-0.5 text-right text-sm font-bold leading-none text-white",
            canUseSuperWater(locale) && "font-super-water",
          )}
        >
          {dayStreakSnapshot !== null || !user ? (
            <span>
              {formatSuperWaterText(
                locale,
                formatNumber(locale, dayStreakSnapshot?.currentStreak ?? 0),
              )}
            </span>
          ) : null}
        </span>
      </button>

      {/* Series leaderboard action */}
      <button
        type="button"
        onClick={() => {
          vibrate("tap");
          requireAuthAction(() => {
            openLeaderboard("streaks");
          }, { nextPath: "/" });
        }}
        className="absolute right-2 top-[7.7rem] z-40 inline-flex size-[2.45rem] touch-manipulation items-center justify-center text-white transition-transform active:scale-[0.98]"
        aria-label={t("leaderboard.streaks")}
        data-mobile-series-leaderboard-action
        data-route-transition-surface
      >
        <Image
          src="/leaderboard/series-leaderboard-icon-v20261006-4.webp"
          alt=""
          aria-hidden="true"
          width={256}
          height={256}
          className="size-[2.45rem] object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.16)]"
        />
        <span
          data-mobile-series-leaderboard-position
          className={cn(
            "absolute -bottom-5 right-[1rem] z-10 inline-flex min-w-max translate-x-3 translate-y-0 items-center justify-end text-right text-[0.68rem] font-bold leading-none text-yellow-300",
            canUseSuperWater(locale) && "font-super-water",
            "origin-top-right rotate-[20deg]",
          )}
        >
          {showSeriesPositionLoading ? (
            <Loader2
              className="size-4 animate-spin text-yellow-300"
              role="status"
              aria-label={t("common.loading")}
            />
          ) : (
            <span>
              {formatSuperWaterText(
                locale,
                t("home.mobile.leaderboardBadge", {
                  position:
                    typeof leaderboardData?.viewer.streakPosition === "number"
                      ? formatNumber(locale, leaderboardData.viewer.streakPosition)
                      : "—",
                }),
              )}
            </span>
          )}
        </span>
      </button>

      {/* Info icon */}
      <button
        type="button"
        onClick={() => {
          vibrate("tap");
          setInfoSheetOpen(true);
        }}
        data-mobile-landing-info-action
        hidden
        className="absolute right-0 top-14 z-50 hidden size-12 touch-manipulation items-center justify-center rounded-full text-white transition-colors hover:text-white/80"
        aria-label={t("home.mobile.infoTitle")}
      >
        <Info className="size-5" aria-hidden="true" />
      </button>

      {/* Rank */}
      <div
        ref={rankRegionRef}
        data-tutorial-target="rank-info"
        style={{
          minHeight: MOBILE_RANK_MIN_HEIGHT,
          height: rankLayoutHeight ?? undefined,
          flex: rankLayoutHeight === null ? undefined : "none",
        }}
        className="relative isolate z-0 -mx-4 flex min-h-0 flex-1 flex-col items-center gap-0.5 overflow-hidden rounded-none px-4 pt-2 pb-1 text-white"
        data-route-transition-surface
      >
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-white to-white/50 dark:from-black dark:to-black/50"
          aria-hidden="true"
        />
        <div className="relative z-10 flex min-h-0 flex-1 w-full flex-col items-center justify-center">
          <button
            type="button"
            onClick={() => {
              vibrate("tap");
              setRankInfoOpen(true);
            }}
            className="inline-flex size-[clamp(1.5rem,calc(100dvh-35rem),20rem)] shrink-0 items-center justify-center transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            aria-label={getRankLabel(stats.rank, locale)}
            data-rank-icon-button
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={RANK_ICON_ASSETS[stats.rank.icon]}
              alt=""
              className="size-full object-contain"
              draggable={false}
            />
          </button>
          <div className="-translate-y-2">
            <h1 className={cn("mt-1 text-center text-lg font-bold text-white", canUseSuperWater(locale) && "font-super-water")}>
              {formatSuperWaterText(locale, getRankLabel(stats.rank, locale))}
            </h1>
            <button
              type="button"
              onClick={() => {
                vibrate("tap");
                const navigationIntent = beginNavigationIntent();
                requireAuthAction(() => {
                  if (!isActiveNavigationIntent(navigationIntent)) return;
                  openLeaderboard("points");
                }, { nextPath: "/leaderboard" });
              }}
              className="mt-0.5 flex cursor-pointer appearance-none items-center justify-center gap-1.5 border-0 bg-transparent p-0 text-[1.45rem] font-bold leading-none text-white focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              aria-label={`${formatNumber(locale, displayedMainPoints)} ${t("home.mobile.pointsLabel")}`}
              data-mobile-main-points
            >
              <ScorePulse pulse={mainPointsPulse} className="gap-1.5">
                <span className={cn("relative top-[5px] text-[#fbbf24]", canUseSuperWater(locale) && "font-super-water")}>
                  {formatSuperWaterText(locale, formatNumber(locale, displayedMainPoints))}
                </span>
                <ScoreIcon size={28} className="h-7 w-auto drop-shadow-[0_6px_16px_rgba(0,0,0,0.22)]" />
              </ScorePulse>
            </button>
          </div>
        </div>
      </div>

      {/* Language selector */}
      <button
        type="button"
        data-mobile-landing-card-language
        onClick={() => {
          vibrate("tap");
          setLanguageSheetOpen(true);
        }}
        className="flex h-14 w-full shrink-0 items-center justify-between rounded-xl border border-black/10 bg-white px-4 text-left text-black transition-colors hover:bg-slate-100"
      >
        <span className="flex items-center gap-3">
          <LanguageFlag code={selectedLanguage} className="h-6 w-9" />
          <span className="text-base font-semibold text-black">
            {getLanguageDisplayName(selectedLanguage, locale)}
          </span>
        </span>
        <span className="text-xs font-semibold text-slate-500">
          {t("home.mobile.cardLanguage")}
        </span>
      </button>

      {/* Inventory progress row */}
      <div className="mt-2 grid shrink-0 grid-cols-3 overflow-hidden rounded-lg border border-border" data-route-transition-surface data-landing-inventory-status-row data-vite-offline-allow-descendants="true">
        <StatusBlock
          title={t("home.mobile.activeCards")}
          count={inventoryCountsPending ? null : activeCount}
          variant="active"
          onClick={() => { if (!inventoryCountsPending) openCardCenter("active"); }}
          dataTutorialTarget="landing-learning-cards"
        />
        <StatusBlock
          title={t("home.mobile.workedCards")}
          count={inventoryCountsPending ? null : workedCount}
          variant="worked"
          onClick={() => { if (!inventoryCountsPending) openCardCenter("active"); }}
        />
        <StatusBlock
          title={t("home.mobile.learnedCards")}
          count={inventoryCountsPending ? null : learnedCount}
          variant="learned"
          onClick={() => { if (!inventoryCountsPending) openCardCenter("learned"); }}
        />
      </div>

      {/* Action buttons */}
      <div className="mt-3 flex shrink-0 flex-col gap-3 pb-1" data-route-transition-surface>
        <ActionButton
          icon={GraduationCap}
          label={t("home.mobile.startLearning")}
          locked={!hydrated || !inventorySnapshotSafe || (inventoryCountsPending && activeCount === 0)}
          onClick={() => {
            if (hydrated && inventorySnapshotSafe && (!inventoryCountsPending || activeCount > 0)) {
              handleStartLearning();
            }
          }}
          variant="active"
          dataTutorialTarget="start-learning"
          offlineAllowed
        />
        <ActionButton
          icon={RotateCcw}
          label={t("home.mobile.repeatLearned")}
          locked={!hydrated || !inventorySnapshotSafe || (inventoryCountsPending && learnedCount === 0)}
          onClick={() => {
            if (hydrated && inventorySnapshotSafe && (!inventoryCountsPending || learnedCount > 0)) {
              handleRepeatLearned();
            }
          }}
          variant="learned"
          dataTutorialTarget="repeat-learned"
        />
      </div>

      <MobileLandingCardCenter
        activeCards={activeForLanguage}
        learnedCards={learnedForLanguage}
        selectedLanguage={selectedLanguage}
        status={cardCenterStatus}
        isOpen={cardCenterOpen}
        isLanguageInventoryReady={!inventoryCountsPending}
        onStatusChange={setCardCenterStatus}
        onOpenChange={handleCardCenterOpenChange}
        onOpenDraw={() => handleDrawCards()}
        onOpenImageTranslate={() => handleOpenImageTranslate()}
        onOpenCreate={() => handleCreateCard()}
        onOpenGroups={() => handleOpenCardGroups()}
        initialCardId={pendingCardPodiumId}
        onInitialCardOpened={() => setPendingCardPodiumId(null)}
        showEmptyDeckPointer={activeCount === 0 && !hasLandingLayerOpen}
      />

      {/* Sheets */}
      <MobileLanguageBottomSheet
        isOpen={languageSheetOpen}
        onClose={() => setLanguageSheetOpen(false)}
        options={languageStats}
        selectedLanguage={selectedLanguage}
        onSelect={handleSelectLanguage}
        optionStyle="navbar"
      />

      <MobileLandingInfoSheet
        isOpen={infoSheetOpen}
        onClose={() => setInfoSheetOpen(false)}
      />

      <MobileRankInfoSheet
        isOpen={rankInfoOpen}
        onClose={() => setRankInfoOpen(false)}
        rank={stats.rank}
        totalPoints={stats.totalPoints}
      />

      <MobileLockedActionSheet
        isOpen={lockedSheet !== null}
        onClose={() => setLockedSheet(null)}
        onExited={handleLockedSheetExited}
        variant={lockedSheet ?? lastLockedSheetVariant}
        onOpenDraw={handleLockedSheetDraw}
        onOpenCreate={handleLockedSheetCreate}
        onOpenGroups={handleLockedSheetGroups}
        onStartLearning={handleLockedSheetStartLearning}
        canStartLearning={isLandingEmptyActionsTest ? false : activeCount > 0}
      />

      {swipeDeckMounted ? (
        <Suspense fallback={null}>
          <MobileCardSwipeOverlay
            open={swipeDeckOpen}
            language={selectedLanguage}
            onClose={() => setSwipeDeckOpen(false)}
            onSubscriptionLimitReached={handleCardLimitReached}
          />
        </Suspense>
      ) : null}
      {customCardMounted ? (
        <Suspense fallback={null}>
          <MobileCustomCardSheet
            open={customCardOpen}
            onClose={() => {
              setCustomCardOpen(false);
              setCustomCardHandoff(null);
            }}
            landingLanguage={selectedLanguage}
            initialTerm={customCardHandoff?.term}
            initialTargetLanguage={customCardHandoff?.targetLanguage}
            initialDirection={customCardHandoff?.direction}
            onSubscriptionLimitReached={handleCardLimitReached}
          />
        </Suspense>
      ) : null}
      {imageTextTranslateMounted ? (
        <Suspense fallback={null}>
          <MobileImageTextTranslateOverlay
            open={imageTextTranslateOpen}
            onClose={() => setImageTextTranslateOpen(false)}
            targetLanguage={selectedLanguage}
            onSubscriptionLimitReached={handleCardLimitReached}
          />
        </Suspense>
      ) : null}
      {groupCardMounted ? (
        <Suspense fallback={null}>
          <MobileCardGroupSheet
            open={groupCardOpen}
            onClose={() => {
              setGroupCardOpen(false);
              setGroupCardHandoff(null);
            }}
            language={selectedLanguage}
            initialExpandedGroup={groupCardHandoff}
            onSubscriptionLimitReached={handleCardLimitReached}
          />
        </Suspense>
      ) : null}

      <MobileGemDetailsSheet
        type={selectedGem}
        open={selectedGem !== null}
        sourceRect={selectedGemSourceRect}
        onPointsFlightStart={handleGemConversionFlightStart}
        onPointsFlightArrive={handleGemConversionFlightArrive}
        onPointsFlightComplete={clearGemConversionFlight}
        onPointsFlightCancel={clearGemConversionFlight}
        onClose={() => {
          setSelectedGem(null);
        }}
      />

      <MobileMedalDetailsSheet
        open={medalDetailsOpen}
        sourceRect={selectedMedalSourceRect}
        medalPosition={medalLeaderboardData?.viewer.medalsPosition ?? null}
        medalPositionLoading={medalLeaderboardLoading}
        onOpenLeaderboard={() => {
          vibrate("tap");
          requireAuthAction(() => {
            setMedalDetailsOpen(false);
            openLeaderboard("medals");
          }, { nextPath: "/" });
        }}
        onClose={() => setMedalDetailsOpen(false)}
      />

      <UpgradeDialog
        open={cardLimitError !== null}
        errorCode={cardLimitError}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setCardLimitError(null);
            setActiveCardLimitDetails(null);
          }
        }}
        selectedLanguage={selectedLanguage}
        activeCardLimitDetails={activeCardLimitDetails}
      />

      <UpgradeDialog
        open={showLanguageMatchDialog}
        errorCode="language_match_not_allowed"
        onOpenChange={(nextOpen) => setShowLanguageMatchDialog(nextOpen)}
        onSwapLanguages={() => {
          const currentLocale = locale;
          const currentCardLanguage = selectedLanguage;
          setLocale(currentCardLanguage);
          writeLandingCardLanguage(currentLocale, { notify: true });
          void updateLanguagePreferenceAction({
            field: "preferred_ui_locale",
            value: currentCardLanguage,
          }).catch(() => undefined);
          void updateLanguagePreferenceAction({
            field: "preferred_language_code",
            value: currentLocale,
          }).catch(() => undefined);
          setSelectedLanguage(currentLocale);
        }}
      />

      <UpgradeDialog
        open={showLearnedReviewUpgrade}
        errorCode="learned_review_subscription_required"
        onOpenChange={setShowLearnedReviewUpgrade}
      />

      <LearnedReviewIntroDialog
        open={showLearnedReviewIntro}
        onClose={() => setShowLearnedReviewIntro(false)}
        onExited={handleLearnedReviewIntroExited}
        onStart={handleStartLearnedReview}
      />

      <MissionsPanel
        open={missionsPanelOpen}
        onClose={() => setMissionsPanelOpen(false)}
        onExited={handleMissionPanelExited}
        onMissionNavigate={handleMissionNavigate}
      />
    </section>
  );
}

function StatusBlock({
  title,
  count,
  variant,
  onClick,
  dataTutorialTarget,
}: {
  title: string;
  count: number | null;
  variant: "active" | "worked" | "learned";
  onClick?: () => void;
  dataTutorialTarget?: string;
}) {
  const className = cn(
    "flex min-w-0 flex-col items-center justify-center py-2 text-white",
    onClick && "transition-transform active:scale-[0.98]",
    variant === "active" && "bg-action-learn",
    variant === "learned" && "bg-action-learned",
  );
  const style = variant === "worked"
    ? { backgroundColor: "color-mix(in srgb, var(--action-learn) 72%, black)" }
    : undefined;
  const content = (
    <>
      <span className="max-w-full px-1 text-center text-[0.65rem] font-semibold leading-tight sm:text-xs">{title}</span>
      <span className="mt-0.5 text-2xl font-bold leading-none">{count ?? "…"}</span>
    </>
  );

  if (!onClick) {
    return (
      <div
        role="group"
        aria-label={`${title}: ${count ?? "…"}`}
        data-landing-status-block={variant}
        className={className}
        style={style}
      >
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={title}
      data-tutorial-target={dataTutorialTarget}
      data-landing-status-block={variant}
      className={className}
      style={style}
    >
      {content}
    </button>
  );
}

export function TierDetailMenu({
  isOpen,
  onClose,
  selectedTier,
  onTierChange,
  activeCards,
  learnedCards,
  status,
  onStatusChange,
  selectedLanguage,
}: {
  isOpen: boolean;
  onClose: () => void;
  selectedTier: Tier | "all";
  onTierChange: (tier: Tier | "all") => void;
  activeCards: ReturnType<typeof filterInventoryCards>;
  learnedCards: ReturnType<typeof filterInventoryCards>;
  status: "active" | "learned";
  onStatusChange: (status: "active" | "learned") => void;
  selectedLanguage: LanguageCode;
}) {
  const { locale } = useLocale();
  const t = useT();
  const removeCard = useInventoryStore((state) => state.removeCard);
  const pendingCardIds = useInventoryStore((state) => state.pendingCardIds);
  const [displayCardId, setDisplayCardId] = useState<string | null>(null);

  function handleDeleteCard(cardId: string) {
    if (pendingCardIds.has(cardId)) {
      return;
    }

    if (typeof window !== "undefined" && !window.confirm(t("inventory.deleteConfirm"))) {
      return;
    }

    if (displayCardId === cardId) {
      setDisplayCardId(null);
    }

    void removeCard(cardId);
  }

  const sourceCards = status === "active" ? activeCards : learnedCards;
  const filteredCards = selectedTier === "all"
    ? sourceCards
    : sourceCards.filter(({ card }) => card.tier === selectedTier);

  const tierCounts = useMemo(() => {
    const counts: Record<Tier | "all", number> = {
      all: sourceCards.length,
      A1: 0,
      A2: 0,
      B1: 0,
      B2: 0,
      C1: 0,
    };

    for (const item of sourceCards) {
      counts[item.card.tier] += 1;
    }

    return counts;
  }, [sourceCards]);

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex flex-col bg-background transition-opacity duration-300 lg:hidden",
        isOpen ? "opacity-100" : "pointer-events-none opacity-0",
      )}
      aria-hidden={!isOpen}
      inert={!isOpen}
      role="dialog"
      aria-modal={isOpen}
    >
      <div className="flex h-full flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto">
          <div className="sticky top-0 z-10 bg-background-card">
            <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
              <div className="flex gap-1">
                {(["active", "learned"] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => onStatusChange(item)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-sm font-semibold transition-colors",
                      status === item
                        ? item === "active"
                          ? "bg-action-learn text-white"
                          : "bg-action-learned text-white"
                        : "text-foreground-secondary hover:bg-background-muted",
                    )}
                  >
                    {t(`home.mobile.${item}Cards`)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onClose}
                data-tutorial-target="close-collection-menu"
                data-mobile-back-close
                className="inline-flex size-10 items-center justify-center rounded-md text-foreground-secondary transition-colors hover:bg-background-muted hover:text-foreground"
                aria-label={t("common.close")}
              >
                <X className="size-6" aria-hidden="true" />
              </button>
            </div>

            <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-border px-4 py-3 scrollbar-hide">
              <FilterChip
                label={t("home.mobile.allTiers")}
                count={tierCounts.all}
                selected={selectedTier === "all"}
                onClick={() => onTierChange("all")}
              />
              {TIERS.map((tier) => {
                const style = TIER_STYLES[tier];
                return (
                  <FilterChip
                    key={tier}
                    label={tier}
                    count={tierCounts[tier]}
                    selected={selectedTier === tier}
                    onClick={() => onTierChange(tier)}
                    className={cn(style.text, selectedTier === tier && "text-white")}
                    selectedClassName={style.accent}
                  />
                );
              })}
            </div>

            <div
              className={cn(
                "px-4 py-2 text-center text-xs font-semibold text-white",
                status === "active" ? "bg-action-learn" : "bg-action-learned",
              )}
            >
              {t(
                status === "active" ? "home.mobile.activeCardsInfo" : "home.mobile.learnedCardsInfo",
                { language: getLanguageDisplayName(selectedLanguage, locale) },
              )}
            </div>
          </div>

          <div className="p-4">
        {filteredCards.length === 0 ? (
          <p className="py-8 text-center text-sm text-foreground-secondary">
            {t(status === "active" ? "inventory.emptyActiveDescription" : "quiz.noLearnedDescription")}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {filteredCards.map(({ card }) => {
              const tierStyle = TIER_STYLES[card.tier];
              return (
                <div
                  key={card.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    vibrate("tap");
                    setDisplayCardId(card.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") {
                      return;
                    }
                    event.preventDefault();
                    vibrate("tap");
                    setDisplayCardId(card.id);
                  }}
                  aria-label={card.term}
                  className="relative flex flex-col overflow-hidden rounded-xl border border-white/20 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                >
                  <div className="flex items-center justify-between gap-2 bg-white px-3 py-1.5">
                    <p className="break-words text-sm font-bold text-black">{card.term}</p>
                    {status === "active" && (
                      <button
                        type="button"
                        disabled={pendingCardIds.has(card.id)}
                        onClick={(event) => {
                          event.stopPropagation();
                          handleDeleteCard(card.id);
                        }}
                        onKeyDown={(event) => event.stopPropagation()}
                        aria-label={`${card.term} ${t("common.delete")}`}
                        title={t("inventory.deleteConfirm")}
                        className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-transparent text-black transition-colors hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:pointer-events-none disabled:opacity-50"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <div className={cn("relative flex flex-1 flex-col justify-between px-3 py-2", tierStyle.accent)}>
                    <div className="absolute inset-0 bg-black/20" />
                    <p className="relative z-10 text-xs text-white/90 line-clamp-2">
                      {card.translations[locale] || card.translation}
                    </p>
                    <span className="relative z-10 mt-2 inline-flex text-[10px] font-bold text-white">
                      {card.tier}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  </div>

  {displayCardId !== null ? (
    <Suspense fallback={null}>
      <MobileCardPodiumOverlay
        items={filteredCards}
        selectedCardId={displayCardId}
        isOpen
        onSelectedCardChange={setDisplayCardId}
        onClose={() => setDisplayCardId(null)}
      />
    </Suspense>
  ) : null}

</div>
  );
}

function FilterChip({
  label,
  count,
  selected,
  onClick,
  className,
  selectedClassName,
}: {
  label: string;
  count: number;
  selected: boolean;
  onClick: () => void;
  className?: string;
  selectedClassName?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors",
        selected
          ? cn("border-transparent bg-foreground text-background", selectedClassName)
          : cn("border-border bg-background text-foreground-secondary hover:bg-background-muted", className),
      )}
    >
      <span>{label}</span>
      <span className={cn("opacity-80", selected ? "text-background" : "")}>{count}</span>
    </button>
  );
}

function ActionButton({
  icon: Icon,
  label,
  locked,
  onClick,
  variant,
  dataTutorialTarget,
  offlineAllowed = false,
}: {
  icon: typeof GraduationCap;
  label: string;
  locked: boolean;
  onClick: () => void;
  variant: "active" | "learned";
  dataTutorialTarget?: string;
  offlineAllowed?: boolean;
}) {
  return (
    <div className={cn(
      "mobile-primary-action-depth w-full rounded-xl",
      variant === "active" ? "mobile-primary-action-depth--emerald" : "mobile-primary-action-depth--sky",
      locked && "mobile-primary-action-depth--locked",
    )}>
      <button
        type="button"
        onClick={onClick}
        aria-disabled={locked}
        data-tutorial-target={dataTutorialTarget}
        data-vite-offline-allow={offlineAllowed ? "true" : undefined}
        className={cn(
          "flex h-14 w-full items-center justify-center gap-2 rounded-xl border-0 text-base font-bold text-white transition-colors active:scale-[0.98]",
          variant === "active"
            ? locked ? "bg-action-learn hover:bg-action-learn" : "bg-action-learn hover:bg-action-learn-hover"
            : locked ? "bg-action-learned hover:bg-action-learned" : "bg-action-learned hover:bg-action-review-hover",
        )}
      >
        <Icon className="size-5" aria-hidden="true" />
        {label}
      </button>
    </div>
  );
}
