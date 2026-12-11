"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  lazy,
  Suspense,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode, type SyntheticEvent,
} from "react";
import { createPortal, flushSync } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Loader2,
  Medal,
  RefreshCw,
  Star,
  Target,
  Timer,
  Trophy,
  Volume2,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { LANGUAGES } from "@/data/languages";
import { TIER_REQUIREMENTS, TIER_STYLES } from "@/data/tiers";
import { VocabularyCardView } from "@/features/cards/components/vocabulary-card-view";
import { CARD_GROUP_IMAGE_PATHS } from "@/features/cards/card-group-definitions";
import {
  preloadTextQuizFeedbackMascots,
  preloadQuizFeedbackMascotAnimation,
  pickQuizFeedbackMascotAnimation,
  QuizFeedbackMascotAnimationView,
  type QuizFeedbackMascotAnimation,
} from "@/features/quiz/components/quiz-feedback-mascot-animation";
import { useCardPronunciation } from "@/features/cards/card-pronunciation-client";
import {
  getCardTranslation,
  getCardTranslationMeanings,
  getStudyLocale,
} from "@/features/cards/card-localization";
import { getQuizPromptTerm } from "@/features/quiz/quiz-prompt-term";
import { getSingleLineFitFontSize } from "@/features/quiz/single-line-text-fit";
import { speakCardTerm, speakText } from "@/features/cards/card-speech";
import { QuizSpeechBubble, getRandomQuizCharacter } from "@/features/quiz/components/quiz-speech-bubble";
import {
  getCharacterName,
  getCharacterVoiceProfile,
} from "@/features/ai-practice/ai-practice-data";
import {
  countInventoryCards,
  filterInventoryCardMetadata,
} from "@/features/inventory/inventory-selectors";
import { InventoryActionError, useInventoryStore } from "@/features/inventory/inventory-store";
import {
  getLearnedCardNextReviewAt,
  getLocalCardStudyRecord,
  isLearnedCardDue,
} from "@/features/inventory/local-card-study-scheduler";
import { useLocalCardStudyStore } from "@/features/inventory/local-card-study";
import { useQuizInventoryCards } from "@/features/quiz/use-quiz-inventory-cards";
import { recordQuizRouteDiagnostic } from "@/features/quiz/quiz-route-diagnostics";
import { customCardRegistry } from "@/features/cards/custom-card-registry";
import {
  getTierRequirement,
  isAnswerSimilarEnough,
} from "@/features/quiz/quiz-engine";
import {
  getUniqueCardsForRepetition,
} from "@/features/quiz/quiz-deck-order";
import {
  buildCategoryBonusFromGenerated,
  buildFallbackCategoryBonusQuestion,
  buildFallbackSentenceOrderQuestion,
  buildImposterBonusQuestion,
  buildMatchingBonusQuestion,
  getBonusCopy,
  type BonusQuestion,
  type BonusQuestionKind,
  type MatchingBonusQuestion,
} from "@/features/quiz/bonus-questions";
import {
  buildEasyLearningMatchingQuestion,
  EASY_LEARNING_BATCH_SIZE,
  type EasyLearningCandidate,
} from "@/features/quiz/easy-learning-quiz";
import {
  requestCategoryBonusQuestion,
} from "@/features/quiz/bonus-question-client";
import {
  BONUS_QUESTION_TYPE_WEIGHTS,
} from "@/features/quiz/bonus-question-constants";
import {
  getCachedQuizPool,
  getQuizPoolKey as getPreparedQuizPoolKey,
  prepareQuizPool as requestQuizPoolPreparation,
} from "@/features/quiz/quiz-pool-preparation";
import { buildPreparedQuizDeck, getQuizDeckItemKey } from "@/features/quiz/quiz-pool-deck";
import { QuizPresentationSelection } from "@/features/quiz/components/quiz-presentation-selection";
import { QuizPracticeSwipeCard } from "@/features/quiz/components/quiz-practice-swipe-card";
import { QuizPracticeSwipePrompt } from "@/features/quiz/components/quiz-practice-swipe-prompt";
import type { QuizPresentationMode } from "@/features/quiz/quiz-presentation-mode";
import {
  setMobileNavbarBackOverride,
  subscribeMobileNavbarBackRequest,
} from "@/components/mobile-navbar-back";
import type {
  BonusQuizItem,
  ChoiceQuizItem,
  DefinitionQuizItem,
  GroupQuizItem,
  ListeningQuizItem,
  NormalQuizItem,
  PreparedQuizPool,
  SentenceCompletionQuizItem,
  TextQuizItem,
  TrueFalseQuizItem,
  QuizItem,
} from "@/features/quiz/quiz-pool-types";
export type {
  ChoiceQuizItem,
  DefinitionQuizItem,
  GroupQuizItem,
  ListeningQuizItem,
  NormalQuizItem,
  SentenceCompletionQuizItem,
  TextQuizItem,
  TrueFalseQuizItem,
} from "@/features/quiz/quiz-pool-types";
import { PLAN_LIMITS } from "@/features/subscriptions/subscription-limits";
import { UpgradeDialog } from "@/features/subscriptions/components/upgrade-dialog";
import { useSubscription } from "@/features/subscriptions/subscription-client";
import { LearnedCardLimitQuizView } from "@/features/quiz/components/learned-card-limit-quiz-view";
import {
  useAuthSession,
  useRequireAuthAction,
} from "@/features/auth/auth-client";
import { getPointsForTier, getRankForPoints, RANK_ACCENT_COLORS } from "@/features/progress/progress-stats";
import { useProgressStats } from "@/features/progress/progress-client";
import { QuizMobileActionPortal } from "@/features/quiz/components/quiz-mobile-action-portal";
import { QuizWordButton } from "@/features/quiz/components/quiz-word-button";
import { QuizCountSelection } from "@/features/quiz/components/quiz-count-selection";
import {
  preloadQuizCharacterImages,
  preloadQuizImageSources,
} from "@/features/quiz/quiz-video-preload";
import { RankUpMenu } from "@/features/progress/components/rank-progress-popover";
import { acknowledgeRankUp, setQuizRankUpDeferred } from "@/features/progress/rank-up-flow";
import { aiValidateTextAnswer } from "@/features/quiz/ai-validate-answer";
import {
  awardChestPoints,
  claimQuizResultMedals,
  awardQuizBonusPoints,
  awardQuizStreakPoints,
} from "@/features/quiz/actions";
import { useLeaderboardData } from "@/features/leaderboard/use-leaderboard";
import {
  createQuizFlowTestLeaderboardScenario,
  hasReadyQuizPointsLeaderboard,
} from "@/features/quiz/quiz-leaderboard-readiness";
import { isQuizDeckAdditionScheduled } from "@/features/quiz/quiz-deck-addition-schedule";
import { refreshLeaderboardPositions } from "@/features/leaderboard/leaderboard-refresh";
import type { LeaderboardPayload } from "@/features/leaderboard/leaderboard-types";
import { preloadSoundEffects } from "@/lib/sound-effects";
import {
  activateQuizEndPrimaryActionOnTripleTap,
  createQuizEndTripleTapState,
  QUIZ_END_ACTION_TAP_GUARD_GRACE_MS,
  QUIZ_END_CONTINUE_TRIPLE_TAP_WINDOW_MS,
  resetQuizEndTripleTapState,
} from "@/features/quiz/quiz-end-triple-tap";
import { runQuizEndActionAfterSingleTap } from "@/features/quiz/quiz-end-action-tap-guard";
import { ChestOpeningView } from "@/features/quiz/components/chest-opening-view";
import {
  finishCurrentWebAnimations,
  isQuizAnimationFastForwardDoubleTap,
  QuizAnimationFastForwardProvider,
  useQuizAnimationFastForward,
  useQuizAnimationFastForwardRequest,
} from "@/features/quiz/components/quiz-animation-fast-forward";
import type { ChestRewardOutcome, GemBalances, GemRewards } from "@/features/gems/gem-types";
import { createChestRewardPreview } from "@/features/gems/chest-reward-preview";
import { awardProgressGemRewardAction, spendGemAction } from "@/features/gems/gem-actions";
import { ChestCelebrationView } from "@/features/quiz/components/chest-celebration-view";
import { QuizResultMessageView } from "@/features/quiz/components/quiz-result-message-view";
import { ChestIcon } from "@/features/quiz/components/chest-icon";
import { QuizChestRewardGate } from "@/features/quiz/components/quiz-chest-reward-gate";
import { QuizContinuationMotivationView } from "@/features/quiz/components/quiz-continuation-motivation-view";
import { QuizMissionRewardsView } from "@/features/quiz/components/quiz-mission-rewards-view";
import { QuizLeaderboardProgressView } from "@/features/quiz/components/quiz-leaderboard-progress-view";
import type { QuizContinuationMotivationInput } from "@/features/quiz/quiz-continuation-motivations";
import { QuizStartSplash } from "@/features/quiz/components/quiz-start-splash";
import {
  BonusRewardHud,
  EasyLearningMatchingView,
  BonusQuestionView,
} from "@/features/quiz/components/bonus-question-view";
import { QuizStreakCelebrationView } from "@/features/quiz/components/quiz-streak-celebration-view";
import { QuizCompletionProgressView } from "@/features/quiz/components/quiz-completion-progress-view";
import {
  prepareTierFlashTransitionSnapshot,
  preserveStreakRewardHudInTransitionSnapshot,
} from "@/features/quiz/quiz-transition-fallback";
import { QuizWordRepetitionIntroView } from "@/features/quiz/components/quiz-word-repetition-intro-view";
import { QuizWordRepetitionView } from "@/features/quiz/components/quiz-word-repetition-view";
import { QuizMedalRating } from "@/features/quiz/components/quiz-medal-rating";
import {
  preloadQuizCompletionAssets,
  preloadQuizCompletionMotionAssets,
} from "@/features/quiz/quiz-completion-preload";
import {
  getChestTierByCount,
  resolveAwardedChestTier,
  QUIZ_COUNT_OPTIONS,
  getChestPreviewPairForCount,
  getChestRewardPoints,
  getChestCardShortageCount,
  type ChestTier,
  type ChestTierDefinition,
} from "@/features/quiz/chest-rewards";
import { getQuizStreakRewardPoints, getRewardableQuizStreak } from "@/features/quiz/streak-rewards";
import {
  getCorrectAnswerFeedbackDurationMs,
  getCorrectAnswerPlaybackRate,
  QUIZ_BUTTON_FEEDBACK_DURATION_MS,
} from "@/features/quiz/quiz-answer-feedback-timing";
import { getQuizSessionEarnedPoints } from "@/features/quiz/result-rewards";
import { EmptyState } from "@/components/empty-state";
import { SuperWaterText } from "@/components/super-water-text";
import {
  ImageActionButton,
  RESULT_BUTTON_IMAGES,
} from "@/components/image-action-button";
import { useLeaderboardOverlay } from "@/features/leaderboard/components/leaderboard-overlay-provider";
import { markQuizReturnToLanding } from "@/features/daily-streak/daily-streak-landing-return";
import { LanguageFlag } from "@/components/language-flag";
import { ScoreIcon } from "@/components/score-icon";
import { Badge } from "@/components/ui/badge";
import { RankIcon } from "@/features/progress/rank-icons";
import { Button, buttonClassName } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { QuizSkipButton } from "@/features/quiz/components/quiz-skip-button";
import { RewardGemHud, useGemRewardDisplay } from "@/features/progress/components/reward-gem-hud";
import { RewardMedalHud } from "@/features/progress/components/reward-medal-hud";
import { MainPointsDisplay } from "@/features/progress/components/main-points-display";
import { RewardScatter } from "@/features/progress/components/reward-scatter";
import { QuizPerformanceRewardSequence } from "@/features/quiz/components/quiz-performance-reward-sequence";
import {
  getQuizPerformanceRewardBreakdown,
  isQuizPerformanceContinueLocked as getIsQuizPerformanceContinueLocked,
  QUIZ_PERFORMANCE_REWARD_CONTINUE_FAILSAFE_MS,
  type QuizPerformanceRankUp,
} from "@/features/quiz/quiz-performance-rewards";
import { useRewardAnimationGate } from "@/features/progress/reward-animation-gate";
import { GEM_ASSETS, GEM_COSTS } from "@/features/gems/gem-types";
import type { RewardScatterRect } from "@/features/progress/reward-scatter";

import {
  formatCards,
  formatNumber,
  getLanguageDisplayName,
  getRankLabel,
} from "@/i18n/labels";
import { useLocale, useT } from "@/i18n/locale-provider";
import {
  canUseSuperWater,
  formatSuperWaterText,
  formatSuperWaterUppercaseText,
} from "@/lib/super-water";
import { cn } from "@/lib/utils";
import { navigateWithRouteTransition } from "@/lib/route-transition";
import { playSoundEffect } from "@/lib/sound-effects";
import { vibrate } from "@/lib/vibration";
import {
  requestGooglePlayReview,
  sendTwaAnalyticsEvent,
  trackTwaQualityActivation,
} from "@/lib/twa-analytics";
import { trackAnalyticsEvent } from "@/lib/analytics-events";
import { useAppMessage } from "@/components/app-message-provider";
import type {
  InventoryCard,
  LanguageCode,
  LimitErrorCode,
  LocaleCode,
  PracticeMode,
  RankDefinition,
  RankIconId,
  VocabularyCard,
} from "@/types/domain";

type QuizPhase =
  | "language"
  | "quiz-type"
  | "count"
  | "quiz"
  | "easy-learning-quiz"
  | "word-repetition-intro"
  | "word-repetition"
  | "quiz-completion"
  | "streak-celebration"
  | "streak-reward"
  | "celebration"
  | "result-pending"
  | "rank-up"
  | "result"
  | "chest-celebration"
  | "chest";

export type { QuizPhase };

type AdvanceQuizOptions = {
  bypassCelebration?: boolean;
  resultsOverride?: QuizResult;
  lastLearnedOverride?: VocabularyCard | null;
  skipRankUpCheck?: boolean;
};

type ActiveQuizPoolSession = {
  key: string;
  language: LanguageCode;
  sessionId: string;
  targetRegularCount: number;
  items: QuizItem[];
  preparedRegularCount: number;
  complete: boolean;
  deckToken: number;
  generatedCategoryBonusIds: Set<string>;
  bonusCards: VocabularyCard[];
  deckAdditionCards: VocabularyCard[];
  easyLearningCatalogCandidates: VocabularyCard[];
};

const QUIZ_POOL_QUICK_START_COUNT = 2;

const QuizDeckCardAdditionView = lazy(() =>
  import("@/features/quiz/components/quiz-deck-card-addition-view").then((module) => ({
    default: module.QuizDeckCardAdditionView,
  })),
);

function isQuizPoolReadyToStart(pool: PreparedQuizPool, hasFixedQuestionType: boolean) {
  if (pool.complete) return true;
  if (hasFixedQuestionType) return false;
  const requiredCount = Math.min(QUIZ_POOL_QUICK_START_COUNT, pool.totalCandidateCount);
  return requiredCount > 0 && pool.regularItems.length >= requiredCount;
}

type QuizViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

type PendingQuizTransition = {
  finish: () => void;
  cancel: () => void;
};

const MODE_STYLE = {
  active: {
    bg: "bg-action-learn",
    border: "border-[var(--action-learn)]",
    hover: "hover:bg-action-learn-hover",
  },
  learned: {
    bg: "bg-action-learned",
    border: "border-[var(--action-learned)]",
    hover: "hover:bg-action-review-hover",
  },
} as const;

function playQuizAnswerPressSound(
  isCorrect: boolean,
  correctPlaybackRate = 1,
) {
  if (!isCorrect) {
    playSoundEffect("incorrect");
    return;
  }

  if (correctPlaybackRate === 1) {
    playSoundEffect("correct");
    return;
  }

  playSoundEffect("correct", { playbackRate: correctPlaybackRate });
}

function clearReverseQuizTransitionStyles() {
  if (typeof document === "undefined") return;

  document.querySelectorAll<HTMLElement>(".quiz-flow-enter-right").forEach((element) => {
    if (element.closest("[data-quiz-transition-fallback-old]")) return;
    element.classList.remove("quiz-flow-enter-right");
  });
  document.documentElement.removeAttribute("data-quiz-flow-reverse-transition");
}

const QUIZ_COUNT_BUTTON_COLORS = [
  "bg-yellow-400",
  "bg-red-500",
  "bg-green-500",
  "bg-blue-500",
] as const;

const QUIZ_COUNT_IMAGE_PATHS: Record<number, string> = {
  10: "/quiz/count-options/10.webp",
  20: "/quiz/count-options/20.webp",
  30: "/quiz/count-options/30.webp",
  50: "/quiz/count-options/50.webp",
};

const QUIZ_COUNT_IMAGE_CIRCLE_CLASS =
  "flex size-[clamp(8.75rem,23vw,14.5rem)] shrink-0 translate-y-2 items-center justify-center rounded-full bg-white p-[clamp(0.55rem,1.45vw,1rem)] shadow-[0_0.4rem_0.9rem_rgba(0,0,0,0.14)] sm:translate-y-3";

const COUNT_INTRO_HOLD_DURATION_MS = 1700;
const COUNT_BUTTON_STAGGER_DURATION_MS = 100;
const COUNT_BUTTON_ENTER_DURATION_MS = 680;
const COUNT_BUTTONS_ENTER_TOTAL_DURATION_MS =
  COUNT_BUTTON_ENTER_DURATION_MS +
  COUNT_BUTTON_STAGGER_DURATION_MS * (QUIZ_COUNT_OPTIONS.length - 1);
const COUNT_CENTER_ENTER_DELAY_MS =
  COUNT_BUTTON_STAGGER_DURATION_MS * QUIZ_COUNT_OPTIONS.length;
const COUNT_INTRO_EXIT_DURATION_MS = 500;
const COUNT_SELECTION_COVER_DURATION_MS = 820;

function getQuizCountButtonColor(count: number) {
  const index = QUIZ_COUNT_OPTIONS.findIndex((option) => option === count);
  return QUIZ_COUNT_BUTTON_COLORS[index >= 0 ? index : 0];
}

function getPreparedQuizImageSources(pool: PreparedQuizPool) {
  const sources = new Set<string>();

  for (const item of pool.regularItems) {
    if (item.questionType === "group") {
      for (const option of item.question.options) {
        sources.add(CARD_GROUP_IMAGE_PATHS[option.group.id]);
      }
    } else if (item.isBonus && item.bonusQuestion.kind === "imposter") {
      sources.add(item.bonusQuestion.groupImageSrc);
    }
  }

  for (const plan of pool.bonusPlans) {
    if (plan.fallback?.kind === "imposter") {
      sources.add(plan.fallback.groupImageSrc);
    }
  }

  return [...sources];
}

const RESULT_CARD_TONES = {
  correct: "border-[#2ee88a] text-[#2ee88a]",
  incorrect: "border-[#ff4f61] text-[#ff4f61]",
  learned: "border-amber-400 text-amber-400",
} as const;

const QUIZ_CARD_FLIP_DURATION_MS = 250;
const QUIZ_CARD_GROW_DURATION_MS = 480;
const QUIZ_CARD_LARGE_HOLD_DURATION_MS = 1_400;
const QUIZ_CARD_REVEAL_ENTER_DURATION_MS = 360;
const QUIZ_CARD_PROGRESS_ADVANCE_DURATION_MS = 900;
const QUIZ_CARD_LEVEL_UP_SHRINK_DURATION_MS = 300;
const QUIZ_CARD_LEVEL_UP_ANIMATION_FALLBACK_BUFFER_MS = 40;
const QUIZ_CARD_PROGRESS_IDLE_ROTATION_DURATION_MS = 800;
const QUIZ_QUESTION_ENTRY_DURATION_MS = 360;
const QUIZ_FLOW_TRANSITION_DURATION_MS = 360;
const BONUS_REWARD_REQUEST_FALLBACK_MS = 8_000;
const BONUS_REWARD_FLIGHT_FALLBACK_MS = 4_000;
// The real completion signal is animationend. This small buffer is used only
// when a WebView drops that event, so its timer cannot win the race and start
// the transition before the final animation frame.
const QUIZ_CORRECT_ANIMATION_FALLBACK_BUFFER_MS = 50;
const QUIZ_COMPLETION_TOPBAR_FADE_DURATION_MS = 720;
const QUIZ_FLOW_INCOMING_DELAY_MS = 500;
const QUIZ_CARD_PROGRESS_FOOTER_HEIGHT_PX = 56;
const QUIZ_CARD_RETURN_SETTLE_DURATION_MS = QUIZ_CARD_GROW_DURATION_MS + 80;
const QUIZ_CARD_COMPACT_SCALE = 0.78;
const QUIZ_CARD_CENTER_SCALE = 1.35;

const TIER_RAY_COLOR_VARIABLES: Record<VocabularyCard["tier"], string> = {
  A1: "var(--tier-a1)",
  A2: "var(--tier-a2)",
  B1: "var(--tier-b1)",
  B2: "var(--tier-b2)",
  C1: "var(--tier-c1)",
};

function QuizTierRayField({
  tier,
  fading = false,
}: {
  tier: VocabularyCard["tier"];
  fading?: boolean;
}) {
  return (
    <div
      className={cn("quiz-tier-ray-field", fading && "quiz-tier-ray-field--fading")}
      style={{ "--quiz-tier-ray-color": TIER_RAY_COLOR_VARIABLES[tier] } as CSSProperties}
      aria-hidden="true"
    />
  );
}

type QuizCardFeedbackStage = "idle" | "appearing" | "growing" | "revealing" | "updating";

interface QuizRerollAction {
  onReroll: () => void;
  disabled: boolean;
  loading: boolean;
}

export interface QuizCardProgressFeedback {
  id: string;
  cardId: string;
  stage: Exclude<QuizCardFeedbackStage, "idle">;
  baseCount: number;
  targetCount: number;
}

export interface QuizCardProgressRevealItem {
  card: VocabularyCard;
  inventoryCard: InventoryCard;
}

interface QuizResult {
  correct: VocabularyCard[];
  incorrect: VocabularyCard[];
  learned: VocabularyCard[];
  bonusCorrect?: number;
  bonusIncorrect?: number;
}

function getQuizAchievementCards(results: QuizResult) {
  const learnedCards = Array.from(
    new Map(results.learned.map((card) => [card.id, card])).values(),
  );
  const learnedIds = new Set(learnedCards.map((card) => card.id));
  const advancedCards = Array.from(
    new Map(
      results.correct
        .filter((card) => !learnedIds.has(card.id))
        .map((card) => [card.id, card]),
    ).values(),
  );

  return { learnedCards, advancedCards };
}

type QuizPerformanceLevel = "high" | "mediumHigh" | "mediumLow" | "low";
type QuizPerformanceMessageKey =
  | "quiz.resultMessageHigh1"
  | "quiz.resultMessageHigh2"
  | "quiz.resultMessageHigh3"
  | "quiz.resultMessageHigh4"
  | "quiz.resultMessageHigh5"
  | "quiz.resultMessageHigh6"
  | "quiz.resultMessageHigh7"
  | "quiz.resultMessageHigh8"
  | "quiz.resultMessageMediumHigh1"
  | "quiz.resultMessageMediumHigh2"
  | "quiz.resultMessageMediumHigh3"
  | "quiz.resultMessageMediumHigh4"
  | "quiz.resultMessageMediumHigh5"
  | "quiz.resultMessageMediumHigh6"
  | "quiz.resultMessageMediumHigh7"
  | "quiz.resultMessageMediumLow1"
  | "quiz.resultMessageMediumLow2"
  | "quiz.resultMessageMediumLow3"
  | "quiz.resultMessageMediumLow4"
  | "quiz.resultMessageMediumLow5"
  | "quiz.resultMessageLow1"
  | "quiz.resultMessageLow2"
  | "quiz.resultMessageLow3"
  | "quiz.resultMessageLow4"
  | "quiz.resultMessageLow5"
  | "quiz.resultMessageLow6";

type QuizPerformanceSummary = {
  accuracy: number;
  chestUnlocked: boolean;
  icon: typeof Trophy;
  level: QuizPerformanceLevel;
  messageKeys: readonly QuizPerformanceMessageKey[];
  ringClassName: string;
  textClassName: string;
};

const QUIZ_RESULT_MESSAGE_KEYS: Record<
  QuizPerformanceLevel,
  readonly QuizPerformanceMessageKey[]
> = {
  high: [
    "quiz.resultMessageHigh1",
    "quiz.resultMessageHigh2",
    "quiz.resultMessageHigh3",
    "quiz.resultMessageHigh4",
    "quiz.resultMessageHigh6",
    "quiz.resultMessageHigh7",
    "quiz.resultMessageHigh8",
  ],
  mediumHigh: [
    "quiz.resultMessageMediumHigh1",
    "quiz.resultMessageMediumHigh2",
    "quiz.resultMessageMediumHigh3",
    "quiz.resultMessageMediumHigh4",
    "quiz.resultMessageMediumHigh5",
    "quiz.resultMessageMediumHigh6",
    "quiz.resultMessageMediumHigh7",
  ],
  mediumLow: [
    "quiz.resultMessageMediumLow1",
    "quiz.resultMessageMediumLow2",
    "quiz.resultMessageMediumLow3",
    "quiz.resultMessageMediumLow4",
    "quiz.resultMessageMediumLow5",
  ],
  low: [
    "quiz.resultMessageLow1",
    "quiz.resultMessageLow2",
    "quiz.resultMessageLow3",
    "quiz.resultMessageLow4",
    "quiz.resultMessageLow5",
    "quiz.resultMessageLow6",
  ],
};

function getQuizResultMessageKey(
  messageKeys: readonly QuizPerformanceMessageKey[],
  results: QuizResult,
  selectedCount: number | null,
  chestOpened: boolean,
) {
  if (messageKeys.length === 0) {
    return "quiz.resultMessageMediumHigh1" as const;
  }

  const seed = [
    String(selectedCount ?? "none"),
    chestOpened ? "opened" : "closed",
    ...results.correct.map((card) => card.id),
    "|",
    ...results.incorrect.map((card) => card.id),
    "|",
    ...results.learned.map((card) => card.id),
    "|bonus",
    String(results.bonusCorrect ?? 0),
    String(results.bonusIncorrect ?? 0),
  ].join(":");

  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }

  return messageKeys[hash % messageKeys.length] ?? messageKeys[0];
}

function getPresentationResultMessageKey(
  messageKey: ReturnType<typeof getQuizResultMessageKey>,
  presentationMode: QuizPresentationMode,
) {
  if (presentationMode !== "easy") return messageKey;
  if (messageKey === "quiz.resultMessageMediumLow3") {
    return "quiz.practiceResultMessageMediumLow3" as const;
  }
  if (messageKey === "quiz.resultMessageLow4") {
    return "quiz.practiceResultMessageLow4" as const;
  }
  return messageKey;
}

const TEXT_MASCOT_SELECTION_ROLLS = [0.99, 0.6, 0.2] as const;

function formatQuizDuration(totalSeconds: number) {
  const normalizedSeconds = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(normalizedSeconds / 60);
  const seconds = normalizedSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function QuizStation({
  mode,
  initialLanguage,
  initialPresentationMode,
  normalQuestionType = null,
  bonusAfterEachNormalQuestion = false,
  quizCompletionTest = false,
  quizFlowTest = false,
  quizWordRepetitionTest = false,
  onPhaseChange,
  onBackToMode,
  onBackToLanding,
}: {
  mode: PracticeMode;
  initialLanguage?: LanguageCode;
  initialPresentationMode?: QuizPresentationMode;
  normalQuestionType?: NormalQuizItem["questionType"] | null;
  bonusAfterEachNormalQuestion?: boolean;
  quizCompletionTest?: boolean;
  quizFlowTest?: boolean;
  quizWordRepetitionTest?: boolean;
  onPhaseChange?: (phase: QuizPhase) => void;
  onBackToMode?: () => void;
  onBackToLanding?: () => void;
}) {
  const [phase, setPhase] = useState<QuizPhase>(
    initialLanguage
      ? initialPresentationMode
        ? "count"
        : "quiz-type"
      : "language",
  );
  const [quizPresentationMode, setQuizPresentationMode] = useState<QuizPresentationMode>(
    initialPresentationMode ?? "classic",
  );
  const {
    cards,
    refreshSnapshot: refreshResultInventorySnapshot,
  } = useQuizInventoryCards(phase === "result");
  const hydrated = useInventoryStore((state) => state.hydrated);
  const cloudEnabled = useInventoryStore((state) => state.cloudEnabled);
  const cloudLoading = useInventoryStore((state) => state.cloudLoading);
  const cloudLoadComplete = useInventoryStore((state) => state.cloudLoadComplete);
  const recordAnswer = useInventoryStore((state) => state.recordAnswer);
  const localStudyByCardId = useLocalCardStudyStore((state) => state.cards);
  // Keep the pool cutoff stable between renders, but refresh it when local study data changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const studyReviewNow = useMemo(() => Date.now(), [localStudyByCardId]);
  const { entitlements, refreshEntitlements } = useSubscription();
  const { locale } = useLocale();
  const t = useT();
  const { showMessage } = useAppMessage();
  const router = useRouter();
  const requireAuthAction = useRequireAuthAction();
  const {
    user,
    updateProfileField,
    refreshProfile,
    reserveGemSpend,
    settleGemSpend,
    rollbackGemSpend,
  } = useAuthSession();
  const { stats, refreshStats } = useProgressStats();
  const {
    data: quizLeaderboardData,
    loading: quizLeaderboardLoading,
    refreshing: quizLeaderboardRefreshing,
  } = useLeaderboardData({ enabled: Boolean(user), mode: "points" });
  const handlePerformanceRewardError = useCallback(() => {
    showMessage(t("inventory.error.operationFailed"), "error");
  }, [showMessage, t]);
  const handlePerformanceRewardPersisted = useCallback(async (pointsBeforeAward: number): Promise<QuizPerformanceRankUp | null> => {
    const previousRank = getRankForPoints(pointsBeforeAward);
    refreshLeaderboardPositions();
    try {
      await refreshStats();
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    } catch {
      return null;
    }

    const currentRank = statsRef.current.rank;
    return currentRank.minPoints > previousRank.minPoints
      ? { fromRank: previousRank, rank: currentRank }
      : null;
  }, [refreshStats]);
  const chestRewardsEnabled = mode === "active";

  const [isPreparingQuizPool, setIsPreparingQuizPool] = useState(Boolean(initialLanguage));
  const [isWaitingForQuizPool, setIsWaitingForQuizPool] = useState(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const [selectedLanguage, setSelectedLanguage] = useState<LanguageCode | null>(
    initialLanguage ?? null,
  );
  const [selectedCount, setSelectedCount] = useState<number | null>(null);
  const [awardedChestTier, setAwardedChestTier] = useState<ChestTierDefinition | null>(null);
  const [deck, setDeck] = useState<QuizItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealedPracticeCardKey, setRevealedPracticeCardKey] = useState<string | null>(null);
  const [wordRepetitionCards, setWordRepetitionCards] = useState<VocabularyCard[]>([]);
  const [wordRepetitionIndex, setWordRepetitionIndex] = useState(0);
  const [showingAnswer, setShowingAnswer] = useState(false);
  const [cardProgressFeedback, setCardProgressFeedback] = useState<QuizCardProgressFeedback | null>(null);
  const [textAnswer, setTextAnswer] = useState("");
  const [textResult, setTextResult] = useState<
    "idle" | "correct" | "incorrect"
  >("idle");
  const [lastAnswerCorrect, setLastAnswerCorrect] = useState<boolean | null>(
    null,
  );
  const [lastAnswer, setLastAnswer] = useState<string | null>(null);
  const [results, setResults] = useState<QuizResult>({
    correct: [],
    incorrect: [],
    learned: [],
  });
  const [quizFlowTestCardsState, setQuizFlowTestCardsState] = useState<VocabularyCard[]>([]);
  const [easyLearningQuestion, setEasyLearningQuestion] = useState<MatchingBonusQuestion | null>(null);
  const [easyLearningCandidates, setEasyLearningCandidates] = useState<EasyLearningCandidate[]>([]);
  const [easyLearningCelebrationCards, setEasyLearningCelebrationCards] = useState<VocabularyCard[]>([]);
  const [easyLearningCelebrationIndex, setEasyLearningCelebrationIndex] = useState(0);
  const easyLearningQueueRef = useRef<EasyLearningCandidate[]>([]);
  const easyLearningWrongCardIdsRef = useRef<Set<string>>(new Set());
  const easyLearningAfterLimitCloseRef = useRef<(() => void) | null>(null);
  const [lastLearned, setLastLearned] = useState<VocabularyCard | null>(null);
  const [limitError, setLimitError] = useState<LimitErrorCode | null>(null);
  const [chestOpened, setChestOpened] = useState(false);
  const [celebrationBasePoints, setCelebrationBasePoints] = useState<number | null>(null);
  const [isAiValidating, setIsAiValidating] = useState(false);
  const [aiValidatingSentenceAnswer, setAiValidatingSentenceAnswer] = useState<string | null>(null);
  const [streak, setStreak] = useState(0);
  const [correctAnswerAnimationDurationMs, setCorrectAnswerAnimationDurationMs] = useState(
    QUIZ_BUTTON_FEEDBACK_DURATION_MS,
  );
  const [pendingStreak, setPendingStreak] = useState(false);
  const [maxStreak, setMaxStreak] = useState(0);
  const [quizSessionId, setQuizSessionId] = useState<string | null>(null);
  const [quizDurationSeconds, setQuizDurationSeconds] = useState<number | null>(null);
  const [pendingAnswerWrites, setPendingAnswerWrites] = useState(0);
  const [pendingChestAward, setPendingChestAward] = useState(false);
  const [rerollingQuestion, setRerollingQuestion] = useState(false);
  const [pendingRankUp, setPendingRankUp] = useState<RankDefinition | null>(null);
  const [pendingRankUpFromRank, setPendingRankUpFromRank] = useState<RankDefinition | null>(null);
  const [rankUpReturn, setRankUpReturn] = useState<"quiz" | "result" | null>(null);
  const [bonusFlightActive, setBonusFlightActive] = useState(false);
  const [bonusRewardHudExitVisible, setBonusRewardHudExitVisible] = useState(false);
  const [bonusRewardRevealVisible, setBonusRewardRevealVisible] = useState(false);
  const [bonusRewardReady, setBonusRewardReady] = useState(false);
  const [chestCelebrationNextPhase, setChestCelebrationNextPhase] = useState<
    "chest" | "streak-reward" | "result-pending" | null
  >(null);
  const [quizCompletionNextPhase, setQuizCompletionNextPhase] = useState<
    "streak-reward" | "rank-up" | "result-pending"
  >("result-pending");
  const [quizCompletionTestNextIndex, setQuizCompletionTestNextIndex] = useState<number | null>(null);
  const [resultMessageOnResult, setResultMessageOnResult] = useState(false);
  const [bonusPointFlightEnabled, setBonusPointFlightEnabled] = useState(false);
  const [bonusGemRewards, setBonusGemRewards] = useState<GemRewards>([]);
  const [streakGemRewards, setStreakGemRewards] = useState<GemRewards>([]);
  const [streakGemBalances, setStreakGemBalances] = useState<GemBalances | null>(null);
  const [bonusPointsDisplayed, setBonusPointsDisplayed] = useState(0);
  const [bonusPointsAwarded, setBonusPointsAwarded] = useState(0);
  const [bonusScorePulse, setBonusScorePulse] = useState(0);
  const [supportsViewTransition, setSupportsViewTransition] = useState(false);
  const [countSelectionEnterFromRight, setCountSelectionEnterFromRight] = useState(false);
  const useCssQuizTransitionRef = useRef(false);
  const nextQuizTransitionDirectionRef = useRef<"forward" | "reverse" | null>(null);
  const reverseTransitionTimeoutRef = useRef<number | null>(null);
  const pendingQuizTransitionRef = useRef<PendingQuizTransition | null>(null);
  const autoAdvanceTimeoutRef = useRef<number | null>(null);
  const normalAnswerAdvanceTimeoutRef = useRef<number | null>(null);
  const bonusRewardRevealTimeoutRef = useRef<number | null>(null);
  const bonusRewardAutoAdvanceTimeoutRef = useRef<number | null>(null);
  const bonusRewardHudExitTimeoutRef = useRef<number | null>(null);
  const deferredRecordTimeoutRef = useRef<number | null>(null);
  const cardProgressTimeoutIdsRef = useRef<number[]>([]);
  const correctAnswerAnimationCompletionRef = useRef<(() => void) | null>(null);
  const awardedStreakSessionRef = useRef<string | null>(null);
  const quizStartRankRef = useRef<RankDefinition | null>(null);
  const quizStartLeaderboardPositionRef = useRef<number | null>(null);
  const latestLeaderboardPositionRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (quizLeaderboardData?.mode === "points") {
      latestLeaderboardPositionRef.current = quizLeaderboardData.viewer.pointsPosition;
    }
  }, [quizLeaderboardData?.mode, quizLeaderboardData?.viewer.pointsPosition]);
  const quizStartedAtRef = useRef<number | null>(null);
  const quizBasePointsRef = useRef(stats.totalPoints);
  const quizResultPointsBaseRef = useRef(user?.profile.quizResultPoints ?? 0);
  const statsRef = useRef(stats);
  const pendingAnswerWritesRef = useRef(0);
  const pendingAdvanceRef = useRef<AdvanceQuizOptions | null>(null);
  const rankCheckInFlightRef = useRef(false);
  const rankCheckNeededRef = useRef(false);
  const bonusFlightBaseRef = useRef(0);
  const bonusRewardRequestRef = useRef(0);
  const bonusPointFlightDoneRef = useRef(true);
  const bonusGemFlightDoneRef = useRef(true);
  const bonusGemFinalBalancesRef = useRef<GemBalances | null>(null);
  const bonusRewardFlowCompletedRef = useRef(false);
  const bonusRewardClaimedRef = useRef(false);
  const bonusRewardServerSettledRef = useRef(true);
  const bonusDeckTokenRef = useRef(0);
  const textMascotSequenceRef = useRef<{
    nextIndex: number;
    itemKey: string | null;
    animation: QuizFeedbackMascotAnimation | null;
  }>({
    nextIndex: 0,
    itemKey: null,
    animation: null,
  });
  const preparedQuizPoolRef = useRef<PreparedQuizPool | null>(null);
  const activeQuizPoolSessionRef = useRef<ActiveQuizPoolSession | null>(null);
  const deckAdditionCandidateCards = activeQuizPoolSessionRef.current?.deckAdditionCards ?? [];
  const quizPoolPreparationTokenRef = useRef(0);
  const quizStartPreparationRef = useRef(false);
  const currentIndexRef = useRef(0);
  const showingAnswerRef = useRef(false);
  showingAnswerRef.current = showingAnswer;
  const wordRepetitionCompletedRef = useRef(false);
  const redirectStartedRef = useRef(false);
  const {
    balances: bonusGemDisplayBalances,
    pulse: bonusGemPulse,
    prepare: prepareBonusGemDisplay,
    handleGemArrive: handleBonusGemArrive,
    finish: finishBonusGemDisplay,
  } = useGemRewardDisplay();

  const getNextTextMascotAnimation = useCallback((itemKey: string) => {
    const sequence = textMascotSequenceRef.current;

    if (sequence.itemKey === itemKey && sequence.animation) {
      return sequence.animation;
    }

    const selectionRoll = TEXT_MASCOT_SELECTION_ROLLS[
      sequence.nextIndex % TEXT_MASCOT_SELECTION_ROLLS.length
    ];
    const animation = pickQuizFeedbackMascotAnimation(false, 0, selectionRoll);
    sequence.nextIndex += 1;
    sequence.itemKey = itemKey;
    sequence.animation = animation;
    return animation;
  }, []);

  useLayoutEffect(() => {
    statsRef.current = stats;
  }, [stats]);

  useEffect(() => {
    setSupportsViewTransition(
      typeof document !== "undefined" &&
        typeof (document as QuizViewTransitionDocument).startViewTransition === "function",
    );
  }, []);

  useEffect(() => {
    if (!quizFlowTest) {
      setQuizFlowTestCardsState([]);
      return;
    }

    let active = true;
    void import("@/data/cards").then(({ VOCABULARY_CARDS }) => {
      if (!active) return;
      setQuizFlowTestCardsState(
        VOCABULARY_CARDS
          .filter((card) => card.language === (selectedLanguage ?? "en"))
          .slice(0, 20),
      );
    }).catch(() => {
      if (active) setQuizFlowTestCardsState([]);
    });

    return () => {
      active = false;
    };
  }, [quizFlowTest, selectedLanguage]);

  useEffect(() => {
    return () => {
      // Never leave a fixed snapshot or a promoted count screen behind when
      // Learn unmounts (navigation, auth redirect, or a fast route change).
      // This cleanup deliberately cancels the pending commit: React is
      // unmounting, so there is no next quiz screen to mount anymore.
      pendingQuizTransitionRef.current?.cancel();
      pendingQuizTransitionRef.current = null;
      if (bonusRewardAutoAdvanceTimeoutRef.current !== null) {
        window.clearTimeout(bonusRewardAutoAdvanceTimeoutRef.current);
        bonusRewardAutoAdvanceTimeoutRef.current = null;
      }
      if (bonusRewardHudExitTimeoutRef.current !== null) {
        window.clearTimeout(bonusRewardHudExitTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    // Start fetching and decoding the critical text-question frames while the
    // language/count setup is visible, not after the text screen mounts.
    const releaseQuizCharacterImages = preloadQuizCharacterImages();
    const releaseQuizCompletionAssets = preloadQuizCompletionAssets();
    void preloadTextQuizFeedbackMascots().catch(() => undefined);
    preloadSoundEffects(["bonus-reward-loot"]);

    return () => {
      releaseQuizCharacterImages();
      releaseQuizCompletionAssets();
    };
  }, []);

  useEffect(() => {
    if (phase !== "quiz") return;

    const chestPreviewTiers = selectedCount
      ? getChestPreviewPairForCount(selectedCount) ?? ["wood", "iron"] as const
      : [];
    preloadQuizCompletionMotionAssets({ chestTiers: chestPreviewTiers });
  }, [phase, selectedCount]);

  function clearQuizAnswerFeedbackAnimation() {
    if (typeof document === "undefined") return;

    document.querySelectorAll<HTMLElement>(
      ".animate-quiz-word-button-correct, .quiz-word-button-correct-shine",
    ).forEach((element) => {
      element.classList.remove(
        "animate-quiz-word-button-correct",
        "quiz-word-button-correct-shine",
      );
    });
  }

  type FallbackTransitionSnapshot = {
    snapshot: HTMLElement;
    source: HTMLElement;
  };

  function createFallbackTransitionSnapshot({
    fadeQuizTopBar = false,
    reverseExit = false,
  }: {
    fadeQuizTopBar?: boolean;
    reverseExit?: boolean;
  } = {}): FallbackTransitionSnapshot | null {
    const findLiveTransitionElement = <T extends HTMLElement>(selector: string) =>
      Array.from(document.querySelectorAll<T>(selector)).find(
        (element) =>
          !element.closest(
            "[data-quiz-transition-fallback-old], [data-quiz-transition-fallback-count]",
          ),
      ) ?? null;
    const quizPage = findLiveTransitionElement<HTMLElement>("[data-learn-quiz-page='quiz']");
    const quizStage = fadeQuizTopBar ? quizPage?.parentElement : null;
    const source =
      findLiveTransitionElement<HTMLElement>("[data-bonus-reward-reveal]") ??
      findLiveTransitionElement<HTMLElement>("[data-streak-celebration-view]") ??
      findLiveTransitionElement<HTMLElement>("[data-quiz-completion-progress]") ??
      findLiveTransitionElement<HTMLElement>("[data-quiz-card-progress-reveal]") ??
      findLiveTransitionElement<HTMLElement>("[data-easy-learning-matching-screen]") ??
      findLiveTransitionElement<HTMLElement>("[data-quiz-celebration]") ??
      findLiveTransitionElement<HTMLElement>("[data-quiz-count-selection]") ??
      findLiveTransitionElement<HTMLElement>("[data-quiz-presentation-selection]") ??
      quizStage ??
      quizPage;
    if (!source) return null;

    const isCountSelectionSnapshot = source.matches("[data-quiz-count-selection]");
    const isPresentationSelectionSnapshot = source.matches("[data-quiz-presentation-selection]");
    const isQuizStageSnapshot = source === quizStage;
    const snapshot = source.cloneNode(true) as HTMLElement;
    const sourceStreakLabels = Array.from(
      source.querySelectorAll<HTMLElement>(
        "[data-streak-count-label], [data-streak-reward-text]",
      ),
    );
    const snapshotStreakLabels = Array.from(
      snapshot.querySelectorAll<HTMLElement>(
        "[data-streak-count-label], [data-streak-reward-text]",
      ),
    );
    snapshot.removeAttribute("style");
    snapshot.setAttribute("aria-hidden", "true");
    preserveStreakRewardHudInTransitionSnapshot(source, snapshot);

    // The streak text may already be part-way through (or finished with) its
    // exit animation when the next screen transition starts. A cloned element
    // would restart that CSS animation from opacity 1 and briefly resurrect
    // the text over the outgoing screen. Freeze the clone at the exact visual
    // state of the live label and remove the animation that would replay it.
    sourceStreakLabels.forEach((sourceStreakLabel, index) => {
      const snapshotStreakLabel = snapshotStreakLabels[index];
      if (!snapshotStreakLabel) return;

      const computedLabelStyle = window.getComputedStyle(sourceStreakLabel);
      const streakLabelIsExiting =
        sourceStreakLabel.dataset.streakCountState === "exiting" ||
        sourceStreakLabel.dataset.streakRewardState === "exiting" ||
        sourceStreakLabel.classList.contains("animate-streak-count-exit") ||
        sourceStreakLabel.classList.contains("animate-streak-reward-break") ||
        computedLabelStyle.opacity === "0" ||
        computedLabelStyle.visibility === "hidden";

      if (streakLabelIsExiting) {
        // A cloned label would restart its CSS animation from opacity 1 while
        // the horizontal transition promotes the fallback layer. Remove the
        // label from the snapshot completely instead of relying on an opacity
        // value that some Android WebViews briefly recompute during promotion.
        snapshotStreakLabel.remove();
        sourceStreakLabel.setAttribute(
          "data-quiz-transition-streak-label-vanished",
          "true",
        );
        sourceStreakLabel.style.setProperty("display", "none", "important");
        return;
      }

      snapshotStreakLabel.classList.remove(
        "animate-streak-count-idle",
        "animate-streak-count-exit",
        "animate-streak-reward-text-wiggle",
        "animate-streak-reward-break",
      );
      snapshotStreakLabel.setAttribute(
        "data-quiz-transition-streak-label-frozen",
        "visible",
      );
      snapshotStreakLabel.style.setProperty("animation", "none", "important");
      snapshotStreakLabel.style.setProperty(
        "opacity",
        computedLabelStyle.opacity || "1",
        "important",
      );
      snapshotStreakLabel.style.setProperty(
        "transform",
        computedLabelStyle.transform || "none",
        "important",
      );
      snapshotStreakLabel.style.setProperty(
        "visibility",
        computedLabelStyle.visibility || "visible",
        "important",
      );
    });

    // The streak reward particles are already part-way through their CSS burst
    // when the horizontal transition starts. A cloned snapshot would restart
    // every particle from its initial position, making the burst visibly spawn
    // again over the outgoing screen. Freeze each cloned particle at the exact
    // computed transform/opacity of the live particle instead.
    const sourceStreakParticles = Array.from(
      source.querySelectorAll<HTMLElement>(
        "[data-streak-particle-layer] .streak-count-particle",
      ),
    );
    const snapshotStreakParticles = Array.from(
      snapshot.querySelectorAll<HTMLElement>(
        "[data-streak-particle-layer] .streak-count-particle",
      ),
    );
    sourceStreakParticles.forEach((sourceStreakParticle, index) => {
      const snapshotStreakParticle = snapshotStreakParticles[index];
      if (!snapshotStreakParticle) return;

      const computedParticleStyle = window.getComputedStyle(sourceStreakParticle);
      snapshotStreakParticle.style.setProperty("animation", "none", "important");
      snapshotStreakParticle.style.setProperty(
        "opacity",
        computedParticleStyle.opacity || "1",
        "important",
      );
      snapshotStreakParticle.style.setProperty(
        "transform",
        computedParticleStyle.transform || "none",
        "important",
      );
      snapshotStreakParticle.style.setProperty(
        "visibility",
        computedParticleStyle.visibility || "visible",
        "important",
      );
    });

    // The bonus reward artwork has already exited before the horizontal
    // transition starts. A cloned snapshot would restart its exit animation
    // from opacity 1, briefly bringing the artwork back on the outgoing
    // screen. Keep the snapshot in the same vanished state as the live source.
    const sourceBonusRewardSources = Array.from(
      source.querySelectorAll<HTMLElement>("[data-bonus-reward-source]"),
    );
    const snapshotBonusRewardSources = Array.from(
      snapshot.querySelectorAll<HTMLElement>("[data-bonus-reward-source]"),
    );
    sourceBonusRewardSources.forEach((sourceBonusRewardSource, index) => {
      const snapshotBonusRewardSource = snapshotBonusRewardSources[index];
      if (
        !snapshotBonusRewardSource ||
        sourceBonusRewardSource.dataset.bonusRewardSourceState !== "exiting"
      ) {
        return;
      }

      snapshotBonusRewardSource
        .querySelector<HTMLImageElement>("img")
        ?.remove();
      snapshotBonusRewardSource.setAttribute(
        "data-quiz-transition-bonus-reward-image-vanished",
        "true",
      );
    });
    // The fallback copy is only a visual snapshot. Keep it out of the
    // page-level :has() selectors that control Learn's navbar/viewport mode;
    // otherwise the count screen can briefly re-assert its layout while the
    // first question and its bottom actions are being mounted.
    snapshot.setAttribute("data-quiz-transition-fallback-old", "true");
    // Do not leave the count marker on the detached visual copy. The marker is
    // consumed by Learn's body:has() layout rules; keeping it on the snapshot
    // makes the page switch back to count geometry for one or more frames
    // while the first question is mounting.
    if (isCountSelectionSnapshot) {
      snapshot.removeAttribute("data-quiz-count-selection");
      snapshot.setAttribute("data-quiz-transition-fallback-count", "true");
    }
    if (isPresentationSelectionSnapshot) {
      snapshot.removeAttribute("data-quiz-presentation-selection");
      snapshot.setAttribute("data-quiz-transition-fallback-presentation", "true");
    }
    if (isQuizStageSnapshot) {
      snapshot.setAttribute("data-quiz-transition-fallback-quiz-stage", "true");
    }
    prepareTierFlashTransitionSnapshot(
      source,
      snapshot,
      QUIZ_FLOW_TRANSITION_DURATION_MS,
    );
    if (fadeQuizTopBar) {
      const topBar = snapshot.querySelector<HTMLElement>("[data-mobile-quiz-top-bar]");
      if (topBar) {
        topBar.classList.add("quiz-completion-topbar-fade");

        const removeTopBar = () => {
          topBar.removeEventListener("animationend", handleTopBarAnimationEnd);
          topBar.remove();
        };
        const handleTopBarAnimationEnd = (event: AnimationEvent) => {
          if (
            event.target === topBar &&
            event.animationName === "quiz-completion-topbar-fade"
          ) {
            removeTopBar();
          }
        };

        topBar.addEventListener("animationend", handleTopBarAnimationEnd);
        // Keep the transition robust if animation events are suppressed by a
        // browser or reduced-motion setting.
        window.setTimeout(removeTopBar, QUIZ_COMPLETION_TOPBAR_FADE_DURATION_MS + 40);
      }
    }
    const clearFlowTransitionClass = (element: HTMLElement) => {
      element.classList.remove("quiz-flow-enter-right", "quiz-flow-exit-left");
    };
    clearFlowTransitionClass(snapshot);
    snapshot.querySelectorAll<HTMLElement>(".quiz-flow-enter-right, .quiz-flow-exit-left").forEach(
      clearFlowTransitionClass,
    );
    snapshot.querySelectorAll<HTMLElement>(
      ".animate-quiz-word-button-correct, .quiz-word-button-correct-shine, .animate-quiz-word-button-select, .animate-bonus-incorrect-shake",
    ).forEach((element) => {
      element.classList.remove(
        "animate-quiz-word-button-correct",
        "quiz-word-button-correct-shine",
        "animate-quiz-word-button-select",
        "animate-bonus-incorrect-shake",
      );
      element.style.transform = "none";
    });

    if (isCountSelectionSnapshot) {

      // The count screen is a centered flex layout, while the first question
      // mounts a fixed bottom action row.  Keeping only the outer snapshot
      // fixed is not enough: the flex container can still be re-laid out for
      // one frame when React mounts that row. Freeze the two visible count
      // groups at the exact screen coordinates they had before the update.
      const sourceStack = source.querySelector<HTMLElement>(
        ".quiz-count-selection-mobile-stack",
      );
      const snapshotStack = snapshot.querySelector<HTMLElement>(
        ".quiz-count-selection-mobile-stack",
      );
      if (sourceStack && snapshotStack) {
        const stackRect = sourceStack.getBoundingClientRect();

        snapshotStack.style.setProperty("position", "absolute", "important");
        snapshotStack.style.setProperty("inset", "0", "important");
        snapshotStack.style.setProperty("width", `${stackRect.width}px`, "important");
        snapshotStack.style.setProperty("height", `${stackRect.height}px`, "important");
        snapshotStack.style.setProperty("min-height", `${stackRect.height}px`, "important");
        snapshotStack.style.setProperty("max-height", `${stackRect.height}px`, "important");
        snapshotStack.style.setProperty("overflow", "hidden", "important");
        snapshotStack.style.setProperty("transform", "none", "important");

        const visualPairs: Array<[HTMLElement | null, HTMLElement | null]> = [
          [
            sourceStack.querySelector<HTMLElement>(".quiz-count-selection-speech"),
            snapshotStack.querySelector<HTMLElement>(".quiz-count-selection-speech"),
          ],
          [
            sourceStack.querySelector<HTMLElement>("[data-quiz-count-options]"),
            snapshotStack.querySelector<HTMLElement>("[data-quiz-count-options]"),
          ],
        ];

        for (const [sourceElement, snapshotElement] of visualPairs) {
          if (!sourceElement || !snapshotElement) continue;

          const rect = sourceElement.getBoundingClientRect();
          snapshotElement.style.setProperty("position", "absolute", "important");
          snapshotElement.style.setProperty("inset", "auto", "important");
          snapshotElement.style.setProperty(
            "left",
            `${rect.left - stackRect.left}px`,
            "important",
          );
          snapshotElement.style.setProperty(
            "top",
            `${rect.top - stackRect.top}px`,
            "important",
          );
          snapshotElement.style.setProperty("width", `${rect.width}px`, "important");
          snapshotElement.style.setProperty("height", `${rect.height}px`, "important");
          snapshotElement.style.setProperty("margin", "0", "important");
          snapshotElement.style.setProperty("transform", "none", "important");
        }
      }
    }
    if (isCountSelectionSnapshot) {
      // Animate a scene wrapper, not the count screen's layout root. The
      // count screen contains a centered/fixed composition; putting the
      // horizontal transform directly on that root makes its first animation
      // frame recalculate the flex/fixed descendants and visibly nudges them
      // upward. The wrapper owns only the horizontal motion now.
      const countTransitionLayer = document.createElement("div");
      countTransitionLayer.className = "quiz-transition-fallback-count-layer";
      countTransitionLayer.setAttribute("aria-hidden", "true");
      countTransitionLayer.setAttribute("data-quiz-transition-fallback-count", "true");
      snapshot.classList.add("quiz-transition-fallback-count-content");
      countTransitionLayer.appendChild(snapshot);
      document.body.appendChild(countTransitionLayer);
      return { snapshot: countTransitionLayer, source };
    }

    snapshot.classList.add("quiz-transition-fallback-old");
    if (reverseExit) {
      const sourceBounds = source.getBoundingClientRect();
      snapshot.style.setProperty(
        "inset",
        `${sourceBounds.top}px ${Math.max(0, window.innerWidth - sourceBounds.right)}px ${Math.max(0, window.innerHeight - sourceBounds.bottom)}px ${sourceBounds.left}px`,
        "important",
      );
      snapshot.style.setProperty("width", `${sourceBounds.width}px`, "important");
      snapshot.style.setProperty("height", `${sourceBounds.height}px`, "important");
      snapshot.style.setProperty("min-height", `${sourceBounds.height}px`, "important");
      snapshot.setAttribute("data-quiz-transition-reverse-snapshot", "true");
    }
    if (reverseExit) snapshot.classList.add("quiz-transition-fallback-exit-right");
    document.body.appendChild(snapshot);
    return { snapshot, source };
  }

  type QuizViewTransitionOptions = {
    delayIncomingMs?: number;
    fadeQuizTopBar?: boolean;
    forceCss?: boolean;
    direction?: "forward" | "reverse";
  };

  function runQuizViewTransition(
    update: () => void,
    {
      delayIncomingMs = 0,
      fadeQuizTopBar = false,
      forceCss = false,
      direction,
    }: QuizViewTransitionOptions = {},
  ) {
    if (typeof document === "undefined") {
      update();
      return;
    }

    const requestedDirection = direction ?? nextQuizTransitionDirectionRef.current ?? "forward";
    nextQuizTransitionDirectionRef.current = null;
    const reverseSwipeTransition =
      quizPresentationMode === "easy" && requestedDirection === "reverse";
    if (reverseTransitionTimeoutRef.current !== null) {
      window.clearTimeout(reverseTransitionTimeoutRef.current);
      reverseTransitionTimeoutRef.current = null;
      clearReverseQuizTransitionStyles();
    }
    if (reverseSwipeTransition) {
      useCssQuizTransitionRef.current = true;
      document.documentElement.setAttribute("data-quiz-flow-reverse-transition", "true");
      reverseTransitionTimeoutRef.current = window.setTimeout(() => {
        clearReverseQuizTransitionStyles();
        reverseTransitionTimeoutRef.current = null;
      }, QUIZ_FLOW_TRANSITION_DURATION_MS + 60);
    }

    // A delayed transition can still be waiting for an animation event when
    // another answer/flow action arrives. Finish that transition first so its
    // snapshot, timer, and hidden source cannot race the new transition.
    const pendingTransition = pendingQuizTransitionRef.current;
    pendingQuizTransitionRef.current = null;
    pendingTransition?.finish();

    const transitionDocument = document as QuizViewTransitionDocument;
    const findLiveTransitionElement = <T extends HTMLElement>(selector: string) =>
      Array.from(document.querySelectorAll<T>(selector)).find(
        (element) =>
          !element.closest(
            "[data-quiz-transition-fallback-old], [data-quiz-transition-fallback-count]",
          ),
      ) ?? null;
    // Count selection and the first quiz question do not share the same
    // geometry: count is normal flow, while the quiz is a fixed viewport.
    // Native View Transitions capture the shared stage after that geometry
    // changes and interpolate its top/height for one frame. Use the explicit
    // snapshot path for this boundary so the old screen is fully detached
    // before the new fixed viewport mounts.
    const isCountBoundary = Boolean(
      findLiveTransitionElement<HTMLElement>("[data-quiz-count-selection]"),
    );
    const isBonusRewardBoundary = Boolean(
      findLiveTransitionElement<HTMLElement>("[data-bonus-reward-reveal]"),
    );
    const isStreakBoundary = Boolean(
      findLiveTransitionElement<HTMLElement>("[data-streak-celebration-view]"),
    );
    const isQuizCompletionBoundary = Boolean(
      findLiveTransitionElement<HTMLElement>("[data-quiz-completion-progress]"),
    );
    const hasNativeTransition =
      typeof transitionDocument.startViewTransition === "function";
    const shouldDelayIncoming = delayIncomingMs > 0;
    // The reward reveal is portaled to document.body, while the next question
    // lives inside the quiz stage. Native View Transitions would capture the
    // underlying bonus question instead of the visible reward screen.
    const useNativeTransition =
      hasNativeTransition &&
      !isCountBoundary &&
      !isBonusRewardBoundary &&
      !isStreakBoundary &&
      !isQuizCompletionBoundary &&
      !fadeQuizTopBar &&
      !shouldDelayIncoming &&
      !reverseSwipeTransition &&
      !forceCss;
    useCssQuizTransitionRef.current = !useNativeTransition;

    if (useNativeTransition) {
      try {
        const transition = transitionDocument.startViewTransition!(() => {
          flushSync(update);
        });
        // The browser may abort the visual transition (for example after a
        // viewport resize) even though its synchronous state update committed.
        // Handle both native promises so that an animation-only abort cannot
        // surface as an unhandled page error or undo the quiz state.
        void transition.ready.catch(() => undefined);
        void transition.finished.catch(() => undefined);
        return;
      } catch {
        // Android WebView can expose startViewTransition but reject a second
        // transition while the previous one is still settling. Fall through
        // to the explicit CSS/snapshot path so the state update is not lost.
        useCssQuizTransitionRef.current = true;
      }
    }

    if (isCountBoundary) {
      const countSource = document.querySelector<HTMLElement>(
        "[data-quiz-count-selection]",
      );

      if (!countSource) {
        update();
        return;
      }

      // Keep the real count DOM alive for the exit. A cloned layer can detach
      // the video element from its playback/layout context, which makes the
      // character appear frozen. The live source is promoted to an isolated
      // viewport layer instead, while its visible groups are pinned to their
      // current coordinates before the horizontal animation begins.
      const countStack = countSource.querySelector<HTMLElement>(
        ".quiz-count-selection-mobile-stack",
      );
      const stackRect = countStack?.getBoundingClientRect();
      const visualElements = countStack
        ? [
            countStack.querySelector<HTMLElement>(".quiz-count-selection-speech"),
            countStack.querySelector<HTMLElement>("[data-quiz-count-options]"),
          ]
        : [];
      // Read every visual rect before promoting the source to fixed. The
      // promotion changes the page/navbar geometry; measuring afterwards is
      // exactly what caused the buttons to jump upward under the bubble.
      const visualRects = visualElements.map((element) =>
        element ? { element, rect: element.getBoundingClientRect() } : null,
      );

      countSource.setAttribute("data-quiz-count-transition-exit", "true");
      countSource.style.setProperty("position", "fixed", "important");
      countSource.style.setProperty("inset", "0", "important");
      countSource.style.setProperty("width", "100vw", "important");
      countSource.style.setProperty("height", "100dvh", "important");
      countSource.style.setProperty("min-height", "100dvh", "important");
      countSource.style.setProperty("display", "block", "important");
      countSource.style.setProperty("padding", "0", "important");
      countSource.style.setProperty("margin", "0", "important");
      countSource.style.setProperty("overflow", "hidden", "important");
      countSource.style.setProperty("z-index", "120", "important");

      if (countStack && stackRect) {
        countStack.style.setProperty("position", "absolute", "important");
        countStack.style.setProperty("inset", "0", "important");
        countStack.style.setProperty("box-sizing", "border-box", "important");
        countStack.style.setProperty("width", `${stackRect.width}px`, "important");
        countStack.style.setProperty("height", `${stackRect.height}px`, "important");
        countStack.style.setProperty("min-height", `${stackRect.height}px`, "important");
        countStack.style.setProperty("max-height", `${stackRect.height}px`, "important");
        countStack.style.setProperty("overflow", "hidden", "important");
        countStack.style.setProperty("transform", "none", "important");

        for (const visual of visualRects) {
          if (!visual) continue;

          const { element: sourceElement, rect } = visual;
          sourceElement.style.setProperty("position", "absolute", "important");
          sourceElement.style.setProperty("inset", "auto", "important");
          sourceElement.style.setProperty(
            "left",
            `${rect.left - stackRect.left}px`,
            "important",
          );
          sourceElement.style.setProperty(
            "top",
            `${rect.top - stackRect.top}px`,
            "important",
          );
          sourceElement.style.setProperty("width", `${rect.width}px`, "important");
          sourceElement.style.setProperty("height", `${rect.height}px`, "important");
          sourceElement.style.setProperty("margin", "0", "important");
          sourceElement.style.setProperty("transform", "none", "important");
        }
      }

      let exitFinished = false;
      let exitFallbackTimer: number | null = null;
      let exitAnimation: Animation | null = null;
      const clearCountExitStyles = () => {
        if (!countSource.isConnected) return;
        countSource.removeAttribute("data-quiz-count-transition-exit");
        countSource.removeAttribute("style");
      };
      const finishCountExit = () => {
        if (exitFinished) return;
        exitFinished = true;
        if (exitFallbackTimer !== null) {
          window.clearTimeout(exitFallbackTimer);
          exitFallbackTimer = null;
        }
        if (pendingQuizTransitionRef.current?.finish === finishCountExit) {
          pendingQuizTransitionRef.current = null;
        }
        try {
          flushSync(update);
        } catch {
          // Keep a non-throwing fallback for WebViews that reject flushSync
          // while an animation callback is being dispatched.
          update();
        }
        window.setTimeout(() => {
          clearCountExitStyles();
        }, 0);
      };

      const cancelCountExit = () => {
        exitFinished = true;
        if (exitFallbackTimer !== null) {
          window.clearTimeout(exitFallbackTimer);
          exitFallbackTimer = null;
        }
        exitAnimation?.cancel();
        clearCountExitStyles();
      };

      pendingQuizTransitionRef.current = {
        finish: finishCountExit,
        cancel: cancelCountExit,
      };

      if (typeof countSource.animate === "function") {
        try {
          exitAnimation = countSource.animate(
            [
              { transform: "translate3d(0, 0, 0)" },
              { transform: "translate3d(-100vw, 0, 0)" },
            ],
            {
              duration: QUIZ_FLOW_TRANSITION_DURATION_MS,
              easing: "cubic-bezier(0.85, 0, 0.15, 1)",
              fill: "forwards",
            },
          );
          exitAnimation.addEventListener("finish", finishCountExit, { once: true });
          exitAnimation.addEventListener("cancel", finishCountExit, { once: true });
        } catch {
          countSource.classList.add("quiz-count-transition-exit-fallback");
        }
      } else {
        countSource.classList.add("quiz-count-transition-exit-fallback");
      }

      // Some Android WebViews expose Element.animate(), but silently omit the
      // finish event when the tab is backgrounded, reduced-motion is active,
      // or the animation is interrupted. The timer is a safety net, never the
      // primary timing source, and is guarded by finishCountExit.
      exitFallbackTimer = window.setTimeout(
        finishCountExit,
        QUIZ_FLOW_TRANSITION_DURATION_MS + 80,
      );
      return;
    }

    const fallbackTransition = createFallbackTransitionSnapshot({
      fadeQuizTopBar,
      reverseExit: reverseSwipeTransition,
    });
    const isCountFallback = Boolean(
      fallbackTransition?.snapshot.hasAttribute("data-quiz-transition-fallback-count"),
    );

    // The live count screen must not participate in layout after its visual
    // copy has been captured. Otherwise the incoming question's action row
    // can still move the old screen for a single frame underneath the copy.
    if (isCountFallback) {
      fallbackTransition?.source.setAttribute(
        "data-quiz-transition-fallback-source-hidden",
        "true",
      );
    }

    if (isCountFallback && fallbackTransition) {
      // Count selection -> first question is intentionally sequential. Do not
      // mount the question while the count snapshot is still exiting: the
      // question's fixed bottom action row would otherwise share the layout
      // phase with the old screen and make it jump vertically.
      let transitionTimer: number | null = null;
      let transitionFinished = false;
      const finishCountFallback = () => {
        if (transitionFinished) return;
        transitionFinished = true;
        if (transitionTimer !== null) {
          window.clearTimeout(transitionTimer);
          transitionTimer = null;
        }
        fallbackTransition.snapshot.remove();
        try {
          flushSync(update);
        } catch {
          update();
        }
        window.setTimeout(() => {
          fallbackTransition.source.removeAttribute(
            "data-quiz-transition-fallback-source-hidden",
          );
        }, 0);
        if (pendingQuizTransitionRef.current?.finish === finishCountFallback) {
          pendingQuizTransitionRef.current = null;
        }
      };
      pendingQuizTransitionRef.current = {
        finish: finishCountFallback,
        cancel: () => {
          if (transitionTimer !== null) window.clearTimeout(transitionTimer);
          fallbackTransition.snapshot.remove();
          fallbackTransition.source.removeAttribute(
            "data-quiz-transition-fallback-source-hidden",
          );
        },
      };
      transitionTimer = window.setTimeout(
        finishCountFallback,
        QUIZ_FLOW_TRANSITION_DURATION_MS,
      );
      return;
    }

    if (shouldDelayIncoming) {
      if (!fallbackTransition) {
        let transitionTimer: number | null = null;
        let transitionFinished = false;
        const finishDelayedUpdate = () => {
          if (transitionFinished) return;
          transitionFinished = true;
          if (transitionTimer !== null) window.clearTimeout(transitionTimer);
          if (pendingQuizTransitionRef.current?.finish === finishDelayedUpdate) {
            pendingQuizTransitionRef.current = null;
          }
          try {
            flushSync(update);
          } catch {
            update();
          }
        };
        pendingQuizTransitionRef.current = {
          finish: finishDelayedUpdate,
          cancel: () => {
            if (transitionTimer !== null) window.clearTimeout(transitionTimer);
          },
        };
        transitionTimer = window.setTimeout(finishDelayedUpdate, delayIncomingMs);
        return;
      }

      // Keep the real outgoing screen from reappearing after the visual copy
      // has completed its exit. The target must mount only after the blank
      // settling interval, so its own entrance animation starts from a clean
      // frame instead of being composited over the previous screen.
      fallbackTransition.source.setAttribute(
        "data-quiz-transition-fallback-source-hidden",
        "true",
      );

      let transitionTimer: number | null = null;
      let transitionFinished = false;
      const finishDelayedTransition = () => {
        if (transitionFinished) return;
        transitionFinished = true;
        if (transitionTimer !== null) {
          window.clearTimeout(transitionTimer);
          transitionTimer = null;
        }
        fallbackTransition.snapshot.remove();
        try {
          flushSync(update);
        } catch {
          update();
        }

        // In the normal case React unmounts the old source during `update`.
        // Restore it defensively when a caller keeps the same source mounted.
        window.setTimeout(() => {
          fallbackTransition.source.removeAttribute(
            "data-quiz-transition-fallback-source-hidden",
          );
        }, 0);
        if (pendingQuizTransitionRef.current?.finish === finishDelayedTransition) {
          pendingQuizTransitionRef.current = null;
        }
      };
      pendingQuizTransitionRef.current = {
        finish: finishDelayedTransition,
        cancel: () => {
          if (transitionTimer !== null) window.clearTimeout(transitionTimer);
          fallbackTransition.snapshot.remove();
          fallbackTransition.source.removeAttribute(
            "data-quiz-transition-fallback-source-hidden",
          );
        },
      };
      transitionTimer = window.setTimeout(
        finishDelayedTransition,
        QUIZ_FLOW_TRANSITION_DURATION_MS + delayIncomingMs,
      );
      return;
    }

    update();
    if (fallbackTransition) {
      window.setTimeout(
        () => {
          fallbackTransition.snapshot.remove();
          if (isCountFallback) {
            fallbackTransition.source.removeAttribute(
              "data-quiz-transition-fallback-source-hidden",
            );
          }
        },
        QUIZ_FLOW_TRANSITION_DURATION_MS,
      );
    }
  }

  const runQuizViewTransitionRef = useRef(runQuizViewTransition);
  runQuizViewTransitionRef.current = runQuizViewTransition;

  function transitionToStreakCelebration() {
    runQuizViewTransition(() => {
      setPendingStreak(false);
      setPhase("streak-celebration");
    }, { forceCss: true });
  }

  useEffect(() => {
  const isQuizInProgress = phase !== "language" && phase !== "quiz-type" && phase !== "count";
    setQuizRankUpDeferred(isQuizInProgress);
    return () => setQuizRankUpDeferred(false);
  }, [phase]);

  const clearCardProgressFeedback = useCallback(() => {
    correctAnswerAnimationCompletionRef.current = null;
    cardProgressTimeoutIdsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
    cardProgressTimeoutIdsRef.current = [];
    setCardProgressFeedback(null);
  }, []);

  const clearNormalAnswerAdvance = useCallback(() => {
    correctAnswerAnimationCompletionRef.current = null;
    if (normalAnswerAdvanceTimeoutRef.current !== null) {
      window.clearTimeout(normalAnswerAdvanceTimeoutRef.current);
      normalAnswerAdvanceTimeoutRef.current = null;
    }
  }, []);

  const startCardProgressFeedback = useCallback((
    item: QuizItem,
    isCorrect: boolean,
    feedbackDurationMs: number,
  ) => {
    const isNormalQuestionLevelUpSimulation =
      normalQuestionType !== null &&
      currentIndex < Math.max(0, deck.length - 2);
    const isNormalQuestionLearnedSimulation =
      normalQuestionType !== null && !isNormalQuestionLevelUpSimulation;

    if (
      mode !== "active" ||
      !isCorrect ||
      (
        item.questionType === "text" &&
        !isNormalQuestionLevelUpSimulation &&
        quizPresentationMode !== "easy"
      ) ||
      isBonusQuizItem(item) ||
      isNormalQuestionLearnedSimulation ||
      (item.willLearn && !isNormalQuestionLevelUpSimulation)
    ) {
      return false;
    }

    clearCardProgressFeedback();

    const id = `${currentIndex}:${item.card.id}`;
    const baseCount = item.inventoryCard.correctCount;
    const targetCount = Math.min(getTierRequirement(item.card.tier), baseCount + 1);

    let revealTimeoutId: number | null = null;
    let revealStarted = false;
    const revealCardProgress = () => {
      if (revealStarted) return;
      revealStarted = true;
      if (correctAnswerAnimationCompletionRef.current === revealCardProgress) {
        correctAnswerAnimationCompletionRef.current = null;
      }
      if (revealTimeoutId !== null) {
        window.clearTimeout(revealTimeoutId);
        cardProgressTimeoutIdsRef.current = cardProgressTimeoutIdsRef.current.filter(
          (activeTimeoutId) => activeTimeoutId !== revealTimeoutId,
        );
      }
      runQuizViewTransition(() => {
        setCardProgressFeedback({
          id,
          cardId: item.card.id,
          stage: "appearing",
          baseCount,
          targetCount,
        });
      });
    };
    revealTimeoutId = window.setTimeout(
      revealCardProgress,
      feedbackDurationMs + QUIZ_CORRECT_ANIMATION_FALLBACK_BUFFER_MS,
    );
    cardProgressTimeoutIdsRef.current.push(revealTimeoutId);

    // Let the card enter after the answer buttons settle. The progress
    // increment itself is intentionally owned by the one-time tap on the
    // reveal screen, so the learner cannot accidentally skip its animation.
    return revealCardProgress;
  }, [clearCardProgressFeedback, currentIndex, deck.length, mode, normalQuestionType, quizPresentationMode]);

  useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);

  const setupBackOverrideEnabled =
    !initialPresentationMode && (phase === "quiz-type" || phase === "count");
  const onBackToLandingRef = useRef(onBackToLanding);
  onBackToLandingRef.current = onBackToLanding;

  useEffect(() => {
    if (!setupBackOverrideEnabled) return;

    setMobileNavbarBackOverride(true);
    const unsubscribe = subscribeMobileNavbarBackRequest(() => {
      if (phaseRef.current === "count") {
        setPhase("quiz-type");
        return;
      }

      if (phaseRef.current === "quiz-type") {
        if (onBackToLandingRef.current) {
          onBackToLandingRef.current();
        } else {
          navigateWithRouteTransition(() => router.replace("/"));
        }
      }
    });

    return () => {
      unsubscribe();
      setMobileNavbarBackOverride(false);
    };
  }, [setupBackOverrideEnabled, router]);

  const effectivePlan = entitlements?.effectivePlan ?? "free";
  const refreshEntitlementsAfterLearnedCardLimitPurchase = useCallback(async () => {
    await refreshEntitlements();
  }, [refreshEntitlements]);

  const eligibleInventoryCards = useMemo(
    () => filterInventoryCardMetadata({ cards, status: mode }).filter(({ inventory, id, sourceKey }) =>
      mode !== "learned" || isLearnedCardDue(
        getLocalCardStudyRecord(localStudyByCardId, inventory.cardId, id, sourceKey),
      ),
    ),
    [cards, localStudyByCardId, mode],
  );
  const allLearnedPracticeCards = useMemo(
    () => filterInventoryCardMetadata({ cards, status: "learned" }).filter(({ language }) => language !== locale),
    [cards, locale],
  );
  const languageStats = useMemo(
    () => LANGUAGES.map((language) => ({
      ...language,
      count: eligibleInventoryCards.filter((card) => card.language === language.code).length,
    })).filter((language) => language.count > 0),
    [eligibleInventoryCards],
  );
  const practiceLanguageStats = useMemo(
    () => languageStats.filter((language) => language.code !== locale),
    [languageStats, locale],
  );
  const hiddenLocalePracticeLanguage = useMemo(
    () => languageStats.find((language) => language.code === locale) ?? null,
    [languageStats, locale],
  );

  const availableCards = useMemo(() => {
    if (!selectedLanguage) return [];
    return eligibleInventoryCards
      .filter((card) => card.language === selectedLanguage);
  }, [eligibleInventoryCards, selectedLanguage]);
  const selectedLearnedPracticeCards = useMemo(
    () => selectedLanguage
      ? filterInventoryCardMetadata({ cards, language: selectedLanguage, status: "learned" })
      : allLearnedPracticeCards,
    [allLearnedPracticeCards, cards, selectedLanguage],
  );
  const nextLearnedReviewAt = useMemo(() => {
    const languageScopedCards = phase === "count" && selectedLanguage
      ? selectedLearnedPracticeCards
      : allLearnedPracticeCards;
    const nextDates = languageScopedCards
      .map(({ inventory, id, sourceKey }) => getLearnedCardNextReviewAt(
        getLocalCardStudyRecord(localStudyByCardId, inventory.cardId, id, sourceKey),
      ))
      .filter((timestamp): timestamp is number => timestamp !== null && timestamp > Date.now());
    return nextDates.length > 0 ? Math.min(...nextDates) : null;
  }, [allLearnedPracticeCards, localStudyByCardId, phase, selectedLanguage, selectedLearnedPracticeCards]);
  const learnedReviewNotDue = mode === "learned" &&
    ((phase === "language" && practiceLanguageStats.length === 0 && allLearnedPracticeCards.length > 0) ||
      (phase === "count" && availableCards.length === 0));
  const canRenderPersistedQuizSetup = cards.length > 0;
  const cloudInventoryReady = cloudLoadComplete || (!cloudEnabled && canRenderPersistedQuizSetup);
  const interactionLocked = !hydrated;

  useEffect(() => {
    const hasQuizCardsForCurrentSetup =
      practiceLanguageStats.length > 0 &&
      (!selectedLanguage || (selectedLanguage !== locale && availableCards.length > 0));
    recordQuizRouteDiagnostic({
      layer: "quiz-station",
      mode,
      phase,
      selectedLanguage,
      locale,
      hydrated,
      cloudEnabled,
      cloudLoading,
      cloudLoadComplete,
      cloudInventoryReady,
      rawInventoryCardCount: cards.length,
      eligibleInventoryCardCount: eligibleInventoryCards.length,
      languageStats: languageStats.map(({ code, count }) => ({ code, count })),
      practiceLanguageStats: practiceLanguageStats.map(({ code, count }) => ({ code, count })),
      availableCardCount: availableCards.length,
      hasQuizCardsForCurrentSetup,
      learnedReviewNotDue,
      redirectStarted: redirectStartedRef.current,
    });

    if (learnedReviewNotDue) return;

    if (
      !hydrated ||
      cloudLoading ||
      !cloudInventoryReady ||
      hasQuizCardsForCurrentSetup ||
      (phase !== "language" && phase !== "count") ||
      redirectStartedRef.current
    ) {
      return;
    }

    redirectStartedRef.current = true;
    navigateWithRouteTransition(() => router.replace("/"));
  }, [
    availableCards.length,
    cloudInventoryReady,
    cloudLoading,
    hydrated,
    languageStats.length,
    learnedReviewNotDue,
    locale,
    phase,
    practiceLanguageStats.length,
    router,
    selectedLanguage,
  ]);

  const createQuizPoolRequest = useCallback(
    (language: LanguageCode) => ({
      ownerScope: user?.id ?? "guest",
      cards,
      studyByCardId: localStudyByCardId,
      reviewNow: studyReviewNow,
      customCards: customCardRegistry.list(),
      language,
      mode,
      locale,
      normalQuestionType,
      bonusAfterEachNormalQuestion,
    }),
    [bonusAfterEachNormalQuestion, cards, locale, localStudyByCardId, mode, normalQuestionType, studyReviewNow, user?.id],
  );
  const getQuizPoolKey = useCallback(
    (language: LanguageCode) => getPreparedQuizPoolKey(createQuizPoolRequest(language)),
    [createQuizPoolRequest],
  );
  const prepareQuizPool = useCallback(
    (
      language: LanguageCode,
      onProgress?: (pool: PreparedQuizPool) => void,
      onError?: (error: Error) => void,
    ) => requestQuizPoolPreparation(createQuizPoolRequest(language), onProgress, onError),
    [createQuizPoolRequest],
  );

  const appendPreparedQuizPool = useCallback((pool: PreparedQuizPool) => {
    const session = activeQuizPoolSessionRef.current;
    if (!session || session.key !== pool.key || phaseRef.current !== "quiz") return;
    if (session.complete && !pool.complete) return;

    preloadQuizImageSources(getPreparedQuizImageSources(pool));

    const nextDeck = buildPreparedQuizDeck(pool, {
      targetRegularCount: session.targetRegularCount,
      sessionId: session.sessionId,
      hasFixedQuestionType: normalQuestionType !== null,
      bonusAfterEachNormalQuestion,
      includeBonusQuestions: quizPresentationMode === "classic",
    });
    const previousKeys = session.items.map(getQuizDeckItemKey);
    const nextKeys = nextDeck.items.map(getQuizDeckItemKey);
    const preservesPrefix = previousKeys.length <= nextKeys.length &&
      previousKeys.every((key, index) => key === nextKeys[index]);

    if (!preservesPrefix) {
      session.complete = true;
      session.targetRegularCount = session.preparedRegularCount;
      setDeck((current) => [...current]);
      showMessage(t("inventory.error.operationFailed"), "error");
      return;
    }

    session.bonusCards = pool.bonusCards;
    session.deckAdditionCards = pool.deckAdditionCards;
    session.easyLearningCatalogCandidates = pool.easyLearningCatalogCandidates;
    session.items = nextDeck.items;
    session.preparedRegularCount = Math.min(session.targetRegularCount, pool.regularItems.length);
    if (pool.complete) session.targetRegularCount = session.preparedRegularCount;
    session.complete = pool.complete || session.preparedRegularCount >= session.targetRegularCount;

    setDeck((current) => {
      if (current.length > nextDeck.items.length) return current;
      if (!current.every((item, index) => getQuizDeckItemKey(item) === nextKeys[index])) return current;
      return [...current, ...nextDeck.items.slice(current.length)];
    });

    const newCategoryBonusIds = nextDeck.categoryBonusIds.filter((bonusId) => {
      if (session.generatedCategoryBonusIds.has(bonusId)) return false;
      session.generatedCategoryBonusIds.add(bonusId);
      return true;
    });
    void Promise.all(newCategoryBonusIds.map(async (bonusId) => {
      const generated = await requestCategoryBonusQuestion({
        language: session.language,
        cards: pool.bonusCards,
      });
      if (!generated || bonusDeckTokenRef.current !== session.deckToken) return;

      setDeck((current) => current.map((item, itemIndex) => {
        if (!item.isBonus || item.bonusId !== bonusId || itemIndex <= currentIndexRef.current) return item;
        const generatedQuestion = buildCategoryBonusFromGenerated(
          generated,
          pool.bonusCards,
          bonusId,
        );
        return generatedQuestion ? { ...item, bonusQuestion: generatedQuestion } : item;
      }));
    }));
  }, [bonusAfterEachNormalQuestion, normalQuestionType, quizPresentationMode, showMessage, t]);

  const buildDeck = useCallback(
    (
      language: LanguageCode,
      count: number | null,
      options?: {
        startSplashAlreadyShown?: boolean;
        deferPhase?: boolean;
        preparedPool?: PreparedQuizPool;
      },
    ) => {
      const currentKey = getQuizPoolKey(language);
      const pool = options?.preparedPool?.key === currentKey
        ? options.preparedPool
        : preparedQuizPoolRef.current?.key === currentKey
          ? preparedQuizPoolRef.current
          : getCachedQuizPool(currentKey);
      if (!pool) return;
      preloadQuizImageSources(getPreparedQuizImageSources(pool));
      const targetRegularCount = normalQuestionType || count === null
        ? pool.complete
          ? pool.regularItems.length
          : pool.totalCandidateCount
        : pool.complete
          ? Math.min(count, pool.regularItems.length)
          : Math.min(count, pool.totalCandidateCount);
      const sessionId = createQuizSessionId();
      quizStartedAtRef.current = Date.now();
      quizStartLeaderboardPositionRef.current = latestLeaderboardPositionRef.current;
      setQuizDurationSeconds(null);
      const preparedDeck = buildPreparedQuizDeck(pool, {
        targetRegularCount,
        sessionId,
        hasFixedQuestionType: normalQuestionType !== null,
        bonusAfterEachNormalQuestion,
        includeBonusQuestions: quizPresentationMode === "classic",
      });
      const orderedItems = preparedDeck.items;
      const deckToken = bonusDeckTokenRef.current + 1;
      bonusDeckTokenRef.current = deckToken;
      const preparedRegularCount = Math.min(targetRegularCount, pool.regularItems.length);
      activeQuizPoolSessionRef.current = {
        key: currentKey,
        language,
        sessionId,
        targetRegularCount,
        items: orderedItems,
        preparedRegularCount,
        complete: pool.complete || preparedRegularCount >= targetRegularCount,
        deckToken,
        generatedCategoryBonusIds: new Set(preparedDeck.categoryBonusIds),
        bonusCards: pool.bonusCards,
        deckAdditionCards: pool.deckAdditionCards,
        easyLearningCatalogCandidates: pool.easyLearningCatalogCandidates,
      };
      const repetitionCards = getUniqueCardsForRepetition(
        orderedItems
          .filter((item) => !isBonusQuizItem(item))
          .map((item) => item.card),
      );
      const skippedBonusCount = orderedItems.filter((item) => isBonusQuizItem(item)).length;
      const startsWithWordRepetition = quizWordRepetitionTest && repetitionCards.length > 0;

      setDeck(orderedItems);
      clearCardProgressFeedback();
      currentIndexRef.current = startsWithWordRepetition
        ? Math.max(0, orderedItems.length - 1)
        : 0;
      setCurrentIndex(currentIndexRef.current);
      setWordRepetitionCards(startsWithWordRepetition ? repetitionCards : []);
      setWordRepetitionIndex(0);
      // Every regular quiz should offer the wrong-card repetition flow after
      // its last question. The dedicated repetition test starts with that
      // flow already active, but it must also stay eligible for the same
      // completion guard until those cards are finished.
      wordRepetitionCompletedRef.current = false;
      setShowingAnswer(false);
      setTextAnswer("");
      setTextResult("idle");
      setLastAnswerCorrect(null);
      setLastAnswer(null);
      setAiValidatingSentenceAnswer(null);
      setResults({
        correct: [],
        incorrect: startsWithWordRepetition ? repetitionCards : [],
        learned: [],
        bonusCorrect: 0,
        bonusIncorrect: startsWithWordRepetition ? skippedBonusCount : 0,
      });
      easyLearningQueueRef.current = [];
      easyLearningWrongCardIdsRef.current = new Set();
      easyLearningAfterLimitCloseRef.current = null;
      setEasyLearningQuestion(null);
      setEasyLearningCandidates([]);
      setEasyLearningCelebrationCards([]);
      setEasyLearningCelebrationIndex(0);
      setChestOpened(false);
      setAwardedChestTier(null);
      setChestCelebrationNextPhase(null);
      setQuizCompletionTestNextIndex(null);
      setStreak(0);
      setMaxStreak(0);
      setStreakGemRewards([]);
      setStreakGemBalances(null);
      setQuizSessionId(sessionId);
      awardedStreakSessionRef.current = null;
      quizStartRankRef.current = stats.rank;
      quizBasePointsRef.current = stats.totalPoints;
      quizResultPointsBaseRef.current = user?.profile.quizResultPoints ?? 0;
      setBonusPointsAwarded(0);
      setBonusPointsDisplayed(0);
      setBonusScorePulse(0);
      setBonusFlightActive(false);
      setPendingAnswerWrites(0);
      pendingAnswerWritesRef.current = 0;
      setPendingChestAward(false);
      setPendingRankUp(null);
      setPendingRankUpFromRank(null);
      setRankUpReturn(null);
      rankCheckNeededRef.current = false;
      pendingAdvanceRef.current = null;
      if (!options?.deferPhase) {
        setPhase(startsWithWordRepetition ? "word-repetition-intro" : "quiz");
      }

      void Promise.all(
        preparedDeck.categoryBonusIds.map(async (bonusId) => {
          const generated = await requestCategoryBonusQuestion({
            language,
            cards: pool.bonusCards,
          });

          if (!generated || bonusDeckTokenRef.current !== deckToken) return;

          setDeck((current) => current.map((item, itemIndex) => {
            if (!item.isBonus || item.bonusId !== bonusId || itemIndex <= currentIndexRef.current) return item;
            const generatedQuestion = buildCategoryBonusFromGenerated(
              generated,
              pool.bonusCards,
              bonusId,
            );
            return generatedQuestion ? { ...item, bonusQuestion: generatedQuestion } : item;
          }));
        }),
      );

      void prepareQuizPool(
        language,
        appendPreparedQuizPool,
        (error) => {
          const session = activeQuizPoolSessionRef.current;
          if (!session || session.key !== currentKey) return;
          if (preparedQuizPoolRef.current?.key === currentKey && !preparedQuizPoolRef.current.complete) {
            preparedQuizPoolRef.current = null;
          }
          session.complete = true;
          session.targetRegularCount = session.preparedRegularCount;
          setDeck((current) => [...current]);
          if (!(error instanceof DOMException && error.name === "AbortError")) {
            showMessage(t("inventory.error.operationFailed"), "error");
          }
        },
      ).catch(() => undefined);
    },
    [
      appendPreparedQuizPool,
      clearCardProgressFeedback,
      bonusAfterEachNormalQuestion,
      quizPresentationMode,
      getQuizPoolKey,
      normalQuestionType,
      prepareQuizPool,
      quizWordRepetitionTest,
      user?.profile.quizResultPoints,
      showMessage,
      stats.rank,
      stats.totalPoints,
      t,
    ],
  );

  useEffect(() => {
    const preparationToken = quizPoolPreparationTokenRef.current + 1;
    quizPoolPreparationTokenRef.current = preparationToken;
    quizStartPreparationRef.current = false;

    if ((phase !== "quiz-type" && phase !== "count" && phase !== "result") || !selectedLanguage) {
      setIsPreparingQuizPool(false);
      return;
    }

    const language = selectedLanguage;
    if (phase === "result" && pendingAnswerWrites > 0) return;

    const key = getQuizPoolKey(language);
    const cachedPool = getCachedQuizPool(key);
    if (cachedPool) {
      preparedQuizPoolRef.current = cachedPool;
      if (phase === "count") setIsPreparingQuizPool(false);
      if (phase === "quiz-type") {
        setIsPreparingQuizPool(
          !isQuizPoolReadyToStart(
            cachedPool,
            normalQuestionType !== null || quizWordRepetitionTest,
          ),
        );
      }
      return;
    }

    const shouldShowLoading = phase === "count";
    if (shouldShowLoading) setIsPreparingQuizPool(true);
    const timeoutId = window.setTimeout(() => {
      void prepareQuizPool(language, (pool) => {
        if (quizPoolPreparationTokenRef.current !== preparationToken) return;
        if (getQuizPoolKey(language) !== pool.key) return;
        preparedQuizPoolRef.current = pool;
        if (shouldShowLoading || phase === "quiz-type") {
          setIsPreparingQuizPool(
            !isQuizPoolReadyToStart(pool, normalQuestionType !== null || quizWordRepetitionTest),
          );
        }
      }).catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (preparedQuizPoolRef.current?.key === key && !preparedQuizPoolRef.current.complete) {
          preparedQuizPoolRef.current = null;
        }
        if (
          quizPoolPreparationTokenRef.current === preparationToken &&
          (shouldShowLoading || phase === "quiz-type")
        ) {
          setIsPreparingQuizPool(false);
          showMessage(t("inventory.error.operationFailed"), "error");
        }
      });
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [getQuizPoolKey, normalQuestionType, pendingAnswerWrites, phase, prepareQuizPool, quizWordRepetitionTest, selectedLanguage, showMessage, t]);

  const resetQuestionUi = useCallback(() => {
    clearCardProgressFeedback();
    clearNormalAnswerAdvance();
    if (bonusRewardRevealTimeoutRef.current !== null) {
      window.clearTimeout(bonusRewardRevealTimeoutRef.current);
      bonusRewardRevealTimeoutRef.current = null;
    }
    if (bonusRewardAutoAdvanceTimeoutRef.current !== null) {
      window.clearTimeout(bonusRewardAutoAdvanceTimeoutRef.current);
      bonusRewardAutoAdvanceTimeoutRef.current = null;
    }
    setShowingAnswer(false);
    setTextAnswer("");
    setTextResult("idle");
    setLastAnswerCorrect(null);
    setLastAnswer(null);
    setAiValidatingSentenceAnswer(null);
    setBonusFlightActive(false);
    setBonusRewardRevealVisible(false);
    setBonusRewardReady(false);
    setBonusPointFlightEnabled(false);
    setBonusGemRewards([]);
    bonusRewardClaimedRef.current = false;
  }, [clearCardProgressFeedback, clearNormalAnswerAdvance]);

  async function handleRerollQuestion() {
    const item = deck[currentIndex];
    const cost = GEM_COSTS.rerollQuestion.amount;

    if (
      !user ||
      !item ||
      isBonusQuizItem(item) ||
      showingAnswer ||
      isAiValidating ||
      rerollingQuestion
    ) {
      return;
    }

    const reservation = reserveGemSpend("green", cost);
    if (!reservation) {
      showMessage("insufficient_gems", "error");
      return;
    }

    const rerollIndex = currentIndex;
    setRerollingQuestion(true);
    let catalogCards: VocabularyCard[];
    try {
      ({ VOCABULARY_CARDS: catalogCards } = await import("@/data/cards"));
    } catch {
      rollbackGemSpend(reservation);
      setRerollingQuestion(false);
      showMessage(t("inventory.error.operationFailed"), "error");
      return;
    }
    if (currentIndexRef.current !== rerollIndex || showingAnswerRef.current) {
      rollbackGemSpend(reservation);
      setRerollingQuestion(false);
      return;
    }

    const preparedPool = selectedLanguage && preparedQuizPoolRef.current?.key === getQuizPoolKey(selectedLanguage)
      ? preparedQuizPoolRef.current
      : selectedLanguage
        ? getCachedQuizPool(getQuizPoolKey(selectedLanguage)) ?? null
        : null;
    const bonusCards = preparedPool?.bonusCards.length
      ? preparedPool.bonusCards
      : [item.card];
    const bonusLearnedCards = preparedPool?.bonusLearnedCards ?? [];
    const bonusSeed = `${quizSessionId ?? "reroll"}-${item.card.id}-${rerollIndex}-${Date.now()}`;
    const preferredBonusKind = getBonusKind(new Set());
    const candidateBonusKinds = [
      preferredBonusKind,
      ...shuffle(BONUS_QUESTION_KINDS.filter((kind) => kind !== preferredBonusKind)),
    ];
    let bonusQuestion: BonusQuestion | null = null;

    for (const candidateKind of candidateBonusKinds) {
      bonusQuestion = buildFallbackBonusQuestion(
        candidateKind,
        bonusCards,
        selectedLanguage ?? item.card.language,
        locale,
        `${bonusSeed}-${candidateKind}`,
        catalogCards,
        bonusLearnedCards,
      );
      if (bonusQuestion) break;
    }

    if (!bonusQuestion) {
      rollbackGemSpend(reservation);
      setRerollingQuestion(false);
      showMessage(t("inventory.error.operationFailed"), "error");
      return;
    }

    const replacement: BonusQuizItem = {
      card: item.card,
      inventoryCard: item.inventoryCard,
      willLearn: false,
      isBonus: true,
      bonusId: `${bonusSeed}-${bonusQuestion.kind}`,
      questionType: `bonus-${bonusQuestion.kind}`,
      bonusQuestion,
    };

    // Replace the question immediately. The server mutation is deliberately
    // detached from the quiz interaction so network latency cannot block the UI.
    setDeck((current) => current.map((candidate, index) => index === rerollIndex ? replacement : candidate));
    resetQuestionUi();
    setRerollingQuestion(false);
    playSoundEffect("gem-spend");
    vibrate("tap");

    void (async () => {
      try {
        const result = await spendGemAction("green", cost, "reroll-question");
        if (!result.success) {
          rollbackGemSpend(reservation);
          if (currentIndexRef.current === rerollIndex && !showingAnswerRef.current) {
            setDeck((current) => current.map((candidate, index) => index === rerollIndex && candidate === replacement ? item : candidate));
            resetQuestionUi();
          }
          void refreshProfile().catch(() => undefined);
          showMessage(result.error?.trim() || t("inventory.error.operationFailed"), "error");
          return;
        }

        settleGemSpend(reservation);
        void refreshProfile().catch(() => undefined);
        void refreshStats().catch(() => undefined);
        refreshLeaderboardPositions();
      } catch (error) {
        rollbackGemSpend(reservation);
        if (currentIndexRef.current === rerollIndex && !showingAnswerRef.current) {
          setDeck((current) => current.map((candidate, index) => index === rerollIndex && candidate === replacement ? item : candidate));
          resetQuestionUi();
        }
        void refreshProfile().catch(() => undefined);
        showMessage(
          error instanceof Error && error.message.trim()
            ? error.message
            : t("inventory.error.operationFailed"),
          "error",
        );
      }
    })();
  }

  const announceQuizRankUp = useCallback((rank: RankDefinition) => {
    acknowledgeRankUp(user?.id, rank.id);
    sendTwaAnalyticsEvent("fd_rank_up", {
      params: {
        rank_id: rank.id,
        rank_icon: rank.icon,
        total_points: statsRef.current.totalPoints,
        rank_min_points: rank.minPoints,
      },
    });
  }, [user?.id]);

  const beginEasyLearningBatch = useCallback((pendingCandidates: EasyLearningCandidate[]) => {
    if (!selectedLanguage || quizPresentationMode !== "easy" || mode !== "active") return false;

    const selected: EasyLearningCandidate[] = pendingCandidates.slice(0, EASY_LEARNING_BATCH_SIZE);
    const seenCardIds = new Set(selected.map(({ card }) => card.id));
    const seenTerms = new Set(selected.map(({ card }) => card.term.trim().normalize("NFKC").toLocaleLowerCase()));
    const activePoolSession = activeQuizPoolSessionRef.current;
    const poolCardsByInventoryId = new Map<string, VocabularyCard>();
    for (const card of activePoolSession?.bonusCards ?? []) {
      poolCardsByInventoryId.set(card.id, card);
      poolCardsByInventoryId.set(card.sourceKey, card);
    }
    const inventoryCandidates = cards.flatMap((inventoryCard): EasyLearningCandidate[] => {
      const card = poolCardsByInventoryId.get(inventoryCard.cardId);
      if (!card || card.language !== selectedLanguage) return [];
      return [{ card, inventoryCard, source: inventoryCard.status === "learned" ? "learned" : "active" }];
    });
    const learnedCandidates = shuffle(inventoryCandidates.filter(({ card, inventoryCard }) =>
      inventoryCard?.status === "learned" && isLearnedCardDue(
        getLocalCardStudyRecord(localStudyByCardId, inventoryCard.cardId, card.id, card.sourceKey),
      ),
    )).sort((left, right) => {
      const leftRecord = getLocalCardStudyRecord(localStudyByCardId, left.inventoryCard?.cardId, left.card.id, left.card.sourceKey);
      const rightRecord = getLocalCardStudyRecord(localStudyByCardId, right.inventoryCard?.cardId, right.card.id, right.card.sourceKey);
      return (getLearnedCardNextReviewAt(leftRecord) ?? Number.NEGATIVE_INFINITY)
        - (getLearnedCardNextReviewAt(rightRecord) ?? Number.NEGATIVE_INFINITY);
    });
    const activeCandidates = shuffle(inventoryCandidates.filter(({ card, inventoryCard }) =>
      inventoryCard?.status === "active"
      && inventoryCard.correctCount + 1 >= getTierRequirement(card.tier),
    )).sort((left, right) => {
      const leftRecord = getLocalCardStudyRecord(localStudyByCardId, left.inventoryCard?.cardId, left.card.id, left.card.sourceKey);
      const rightRecord = getLocalCardStudyRecord(localStudyByCardId, right.inventoryCard?.cardId, right.card.id, right.card.sourceKey);
      const leftTime = leftRecord?.lastStudiedAt ? Date.parse(leftRecord.lastStudiedAt) : Number.NEGATIVE_INFINITY;
      const rightTime = rightRecord?.lastStudiedAt ? Date.parse(rightRecord.lastStudiedAt) : Number.NEGATIVE_INFINITY;
      return rightTime - leftTime;
    });
    const ownedIds = new Set(inventoryCandidates.map(({ card }) => card.id));
    const catalogCandidates = shuffle(activePoolSession?.easyLearningCatalogCandidates ?? [])
      .filter((card) => !ownedIds.has(card.id))
      .map((card) => ({ card, inventoryCard: null, source: "catalog" as const }));

    let question: MatchingBonusQuestion | null = null;
    const fillerPriority = [...learnedCandidates, ...activeCandidates, ...catalogCandidates];
    for (const candidate of fillerPriority) {
      if (selected.length >= EASY_LEARNING_BATCH_SIZE) break;
      const normalizedTerm = candidate.card.term.trim().normalize("NFKC").toLocaleLowerCase();
      if (seenCardIds.has(candidate.card.id) || seenTerms.has(normalizedTerm)) continue;

      selected.push(candidate);
      seenCardIds.add(candidate.card.id);
      seenTerms.add(normalizedTerm);
      if (selected.length === EASY_LEARNING_BATCH_SIZE) {
        question = buildEasyLearningMatchingQuestion(
          selected,
          locale,
          `easy-learning-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        );
        if (question) break;
        selected.pop();
        seenCardIds.delete(candidate.card.id);
        seenTerms.delete(normalizedTerm);
      }
    }

    if (!question && selected.length === EASY_LEARNING_BATCH_SIZE) {
      question = buildEasyLearningMatchingQuestion(
        selected,
        locale,
        `easy-learning-${Date.now()}`,
      );
    }
    if (!question || selected.length !== EASY_LEARNING_BATCH_SIZE) {
      showMessage(t("inventory.error.operationFailed"), "error");
      return false;
    }

    easyLearningQueueRef.current = [];
    runQuizViewTransitionRef.current(() => {
      resetQuestionUi();
      setEasyLearningCandidates(selected);
      setEasyLearningQuestion(question);
      setEasyLearningCelebrationCards([]);
      setEasyLearningCelebrationIndex(0);
      setPhase("easy-learning-quiz");
    });
    return true;
  }, [cards, locale, localStudyByCardId, mode, quizPresentationMode, resetQuestionUi, selectedLanguage, showMessage, t]);

  const advanceQuiz = useCallback(
    ({
      bypassCelebration = false,
      resultsOverride,
      lastLearnedOverride,
      skipRankUpCheck = false,
    }: AdvanceQuizOptions = {}) => {
      const learnedCard = lastLearnedOverride === undefined
        ? lastLearned
        : lastLearnedOverride;
      const isNormalQuestionLevelUpSimulation =
        normalQuestionType !== null &&
        currentIndex < Math.max(0, deck.length - 2);

      if (!bypassCelebration && learnedCard && !isNormalQuestionLevelUpSimulation) {
        runQuizViewTransition(() => {
          setLastLearned(learnedCard);
          setPhase("celebration");
        });
        return;
      }

      const hasNextQuestion = currentIndex + 1 < deck.length;

      // A card answer is persisted asynchronously. Wait for that write to
      // settle before comparing ranks, otherwise the quiz could advance with
      // stale progress and the global rank popover could win the race.
      if (
        !skipRankUpCheck &&
        rankCheckNeededRef.current &&
        hasNextQuestion &&
        quizStartRankRef.current
      ) {
        if (pendingAnswerWrites > 0) {
          pendingAdvanceRef.current = {
            bypassCelebration,
            resultsOverride,
            lastLearnedOverride,
          };
          return;
        }

        if (rankCheckInFlightRef.current) {
          return;
        }

        rankCheckInFlightRef.current = true;
        void (async () => {
          const shouldResumeQuiz = true;

          try {
            await refreshStats();
            // ProgressStatsProvider updates its snapshot after inventory/profile
            // writes. Give React one task to commit that snapshot before reading
            // the rank through the ref.
            await new Promise<void>((resolve) => window.setTimeout(resolve, 0));

            const previousRank = quizStartRankRef.current;
            const currentRank = statsRef.current.rank;

            if (previousRank && currentRank.minPoints > previousRank.minPoints) {
              // A rank reached during a quiz is intentionally queued. The
              // learner should finish the quiz before seeing the rank-up
              // screen, so completion/streak rewards can keep their order.
              setPendingRankUpFromRank(previousRank);
              setPendingRankUp(currentRank);
              setRankUpReturn("result");
              quizStartRankRef.current = currentRank;
              rankCheckNeededRef.current = false;
            } else {
              rankCheckNeededRef.current = false;
            }
          } catch {
            // A stats refresh failure must never strand the learner between
            // questions. The regular quiz flow remains the safe fallback.
          } finally {
            rankCheckInFlightRef.current = false;
          }

          if (shouldResumeQuiz) {
            advanceQuizRef.current({
              bypassCelebration,
              resultsOverride,
              lastLearnedOverride,
              skipRankUpCheck: true,
            });
          }
        })();
        return;
      }

      if (!skipRankUpCheck && rankCheckNeededRef.current && hasNextQuestion && rankCheckInFlightRef.current) {
        return;
      }

      const activePoolSession = activeQuizPoolSessionRef.current;
      if (
        currentIndex + 1 >= deck.length &&
        activePoolSession &&
        !activePoolSession.complete
      ) {
        pendingAdvanceRef.current = {
          bypassCelebration,
          resultsOverride,
          lastLearnedOverride,
          skipRankUpCheck,
        };
        setIsWaitingForQuizPool(true);
        return;
      }

      if (
        currentIndex + 1 >= deck.length &&
        quizPresentationMode === "easy" &&
        mode === "active" &&
        easyLearningQueueRef.current.length > 0
      ) {
        if (beginEasyLearningBatch(easyLearningQueueRef.current)) return;
      }

      if (currentIndex + 1 >= deck.length) {
        setIsWaitingForQuizPool(false);
        const quizResults = resultsOverride ?? results;

        if (!wordRepetitionCompletedRef.current) {
          const repetitionCards = getUniqueCardsForRepetition(quizResults.incorrect)
            .filter((card) => !easyLearningWrongCardIdsRef.current.has(card.id));

          if (repetitionCards.length > 0) {
            runQuizViewTransition(() => {
              setWordRepetitionCards(repetitionCards);
              setWordRepetitionIndex(0);
              setPhase("word-repetition-intro");
            });
            return;
          }

          wordRepetitionCompletedRef.current = true;
        }

        if (user && !quizFlowTest && !quizCompletionTest && !quizWordRepetitionTest && !normalQuestionType) {
          const durationSeconds = quizStartedAtRef.current === null
            ? null
            : Math.max(0, Math.round((Date.now() - quizStartedAtRef.current) / 1000));
          const quizAnalyticsProperties = {
            mode,
            correct_count: quizResults.correct.length + (quizResults.bonusCorrect ?? 0),
            incorrect_count: quizResults.incorrect.length + (quizResults.bonusIncorrect ?? 0),
            learned_count: quizResults.learned.length,
            ...(selectedCount !== null ? { selected_count: selectedCount } : {}),
            ...(durationSeconds !== null ? { duration_seconds: durationSeconds } : {}),
          };

          trackAnalyticsEvent("first_quiz_completed", quizAnalyticsProperties, {
            once: true,
            dedupeKey: user.id,
          });
          sendTwaAnalyticsEvent("fd_first_quiz_completed", {
            once: true,
            params: quizAnalyticsProperties,
          });
          trackTwaQualityActivation("first_quiz_completed");
          trackAnalyticsEvent("learn_session_completed", quizAnalyticsProperties);
          sendTwaAnalyticsEvent("fd_learn_session_completed", { params: quizAnalyticsProperties });
        }

        if (quizStartedAtRef.current !== null) {
          setQuizDurationSeconds(
            Math.max(0, Math.round((Date.now() - quizStartedAtRef.current) / 1000)),
          );
        }
        const summary = getQuizPerformanceSummary(
          mode,
          quizResults,
          selectedCount,
          chestOpened,
        );
        const simulatedStreak = quizFlowTest ? Math.max(maxStreak, 5) : maxStreak;
        const simulatedRankUp = quizFlowTest ? stats.nextRank : null;
        const queuedRankUp = pendingRankUp ?? simulatedRankUp;
        const hasRewardChest = quizFlowTest
          ? selectedCount !== null
          : summary.chestUnlocked && selectedCount !== null;

        if (quizFlowTest) {
          setMaxStreak(simulatedStreak);
        }

        if (simulatedRankUp && !pendingRankUp) {
          setPendingRankUpFromRank(stats.rank);
          setPendingRankUp(simulatedRankUp);
          setRankUpReturn("result");
        }

        const nextResultPhase =
          getQuizStreakRewardPoints(simulatedStreak) > 0
            ? "streak-reward"
            : queuedRankUp
              ? "rank-up"
              : "result-pending";

        if (hasRewardChest && selectedCount !== null) {
          setAwardedChestTier(
            quizFlowTest
              ? getChestTierByCount(selectedCount) ?? getChestTierByCount(10) ?? null
              : resolveAwardedChestTier(selectedCount) ?? null,
          );
        }

        if (resultsOverride) {
          setResults(quizResults);
        }
        setQuizCompletionNextPhase(nextResultPhase);
        runQuizViewTransition(
          () => setPhase("quiz-completion"),
          { fadeQuizTopBar: true },
        );
        return;
      }

      if (quizCompletionTest) {
        setQuizCompletionTestNextIndex(currentIndex + 1);
        runQuizViewTransition(
          () => setPhase("quiz-completion"),
          { fadeQuizTopBar: true },
        );
        return;
      }

      const nextIndex = currentIndex + 1;
      runQuizViewTransition(() => {
        currentIndexRef.current = nextIndex;
        setCurrentIndex(nextIndex);
        setIsWaitingForQuizPool(false);
        setBonusRewardRevealVisible(false);
        if (bypassCelebration || isNormalQuestionLevelUpSimulation) {
          setLastLearned(null);
          setCelebrationBasePoints(null);
        }
        resetQuestionUi();
        setPhase("quiz");
      });
    },
    [
      chestOpened,
      currentIndex,
      deck,
      lastLearned,
      quizPresentationMode,
      maxStreak,
      mode,
      normalQuestionType,
      pendingAnswerWrites,
      phase,
      pendingRankUp,
      refreshStats,
      resetQuestionUi,
      results,
      selectedCount,
      quizCompletionTest,
      quizFlowTest,
      announceQuizRankUp,
      stats.nextRank,
      stats.rank,
      beginEasyLearningBatch,
    ],
  );

  function handleWordRepetitionIntroComplete() {
    runQuizViewTransition(() => setPhase("word-repetition"));
  }

  function handleWordRepetitionComplete() {
    const nextIndex = wordRepetitionIndex + 1;

    if (nextIndex < wordRepetitionCards.length) {
      runQuizViewTransition(() => setWordRepetitionIndex(nextIndex));
      return;
    }

    wordRepetitionCompletedRef.current = true;
    setWordRepetitionCards([]);
    setWordRepetitionIndex(0);
    advanceQuizRef.current({
      bypassCelebration: true,
      skipRankUpCheck: true,
    });
  }

  const queueAutoAdvance = useCallback(
    (resultsOverride?: QuizResult) => {
      if (autoAdvanceTimeoutRef.current !== null) {
        window.clearTimeout(autoAdvanceTimeoutRef.current);
      }
      if (normalAnswerAdvanceTimeoutRef.current !== null) {
        window.clearTimeout(normalAnswerAdvanceTimeoutRef.current);
      }
      if (reverseTransitionTimeoutRef.current !== null) {
        window.clearTimeout(reverseTransitionTimeoutRef.current);
        reverseTransitionTimeoutRef.current = null;
        clearReverseQuizTransitionStyles();
      }
      correctAnswerAnimationCompletionRef.current = null;

      autoAdvanceTimeoutRef.current = window.setTimeout(() => {
        advanceQuiz({ bypassCelebration: true, resultsOverride });
        autoAdvanceTimeoutRef.current = null;
      }, 0);
    },
    [advanceQuiz],
  );

  useEffect(
    () => () => {
      if (autoAdvanceTimeoutRef.current !== null) {
        window.clearTimeout(autoAdvanceTimeoutRef.current);
      }
      if (deferredRecordTimeoutRef.current !== null) {
        window.clearTimeout(deferredRecordTimeoutRef.current);
      }
      if (normalAnswerAdvanceTimeoutRef.current !== null) {
        window.clearTimeout(normalAnswerAdvanceTimeoutRef.current);
      }
      if (reverseTransitionTimeoutRef.current !== null) {
        window.clearTimeout(reverseTransitionTimeoutRef.current);
        reverseTransitionTimeoutRef.current = null;
        clearReverseQuizTransitionStyles();
      }
      correctAnswerAnimationCompletionRef.current = null;
      cardProgressTimeoutIdsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
      correctAnswerAnimationCompletionRef.current = null;
    },
    [],
  );

  const advanceQuizRef = useRef(advanceQuiz);

  useEffect(() => {
    advanceQuizRef.current = advanceQuiz;
  });

  useEffect(() => {
    if (phase !== "quiz" || !showingAnswer || lastAnswerCorrect !== true) {
      return;
    }

    const quizViewport = document.querySelector<HTMLElement>(
      '[data-learn-quiz-page="quiz"]',
    );
    if (!quizViewport) return;

    const handleCorrectAnimationEnd = (event: AnimationEvent) => {
      if (event.animationName !== "quiz-word-button-correct") return;
      if (!(event.target instanceof HTMLElement)) return;
      if (event.target.getAttribute("data-quiz-answer-feedback") !== "correct") return;

      const complete = correctAnswerAnimationCompletionRef.current;
      if (!complete) return;

      correctAnswerAnimationCompletionRef.current = null;
      complete();
    };

    quizViewport.addEventListener("animationend", handleCorrectAnimationEnd);
    return () => {
      quizViewport.removeEventListener("animationend", handleCorrectAnimationEnd);
    };
  }, [lastAnswerCorrect, phase, showingAnswer]);

  useEffect(() => {
    if (pendingAnswerWrites > 0 || !pendingAdvanceRef.current || rankCheckInFlightRef.current) {
      return;
    }

    const hasNextPreparedQuestion = currentIndexRef.current + 1 < deck.length;
    const poolSessionComplete = activeQuizPoolSessionRef.current?.complete ?? true;
    if (isWaitingForQuizPool && !hasNextPreparedQuestion && !poolSessionComplete) return;

    const pendingAdvance = pendingAdvanceRef.current;
    pendingAdvanceRef.current = null;
    setIsWaitingForQuizPool(false);
    advanceQuizRef.current(pendingAdvance);
  }, [deck.length, isWaitingForQuizPool, pendingAnswerWrites]);


  function handleSelectLanguage(language: LanguageCode) {
    setSelectedLanguage(language);
    setIsPreparingQuizPool(true);
    setResultMessageOnResult(false);
    setSelectedCount(null);
    setChestOpened(false);
    setAwardedChestTier(null);
    setChestCelebrationNextPhase(null);
    if (initialPresentationMode) {
      setQuizPresentationMode(initialPresentationMode);
      setPhase("count");
    } else {
      setPhase("quiz-type");
    }
  }

  function handleSelectQuizPresentation(presentationMode: QuizPresentationMode) {
    runQuizViewTransition(() => {
      setQuizPresentationMode(presentationMode);
      setCountSelectionEnterFromRight(true);
      setPhase("count");
    }, { forceCss: true });
  }

  function handleStartCount(count: number, _startSplashAlreadyShown = false) {
    if (!selectedLanguage) return;
    const preparedPool = preparedQuizPoolRef.current?.key === getQuizPoolKey(selectedLanguage)
      ? preparedQuizPoolRef.current
      : getCachedQuizPool(getQuizPoolKey(selectedLanguage));
    const canStartFromPreparedPool = preparedPool && isQuizPoolReadyToStart(
      preparedPool,
      normalQuestionType !== null || quizWordRepetitionTest,
    );
    if (!preparedPool || !canStartFromPreparedPool) {
      if (quizStartPreparationRef.current) return;
      quizStartPreparationRef.current = true;
      setIsPreparingQuizPool(true);
      const language = selectedLanguage;
      const key = getQuizPoolKey(language);
      void prepareQuizPool(language, (pool) => {
        if (
          getQuizPoolKey(language) !== key ||
          phaseRef.current !== "count"
        ) return;
        preparedQuizPoolRef.current = pool;
        if (!isQuizPoolReadyToStart(pool, normalQuestionType !== null || quizWordRepetitionTest)) return;
        setIsPreparingQuizPool(false);
        quizStartPreparationRef.current = false;
        handleStartCount(count, _startSplashAlreadyShown);
      }).catch((error: unknown) => {
        if (getQuizPoolKey(language) !== key || phaseRef.current !== "count") return;
        if (preparedQuizPoolRef.current?.key === key && !preparedQuizPoolRef.current.complete) {
          preparedQuizPoolRef.current = null;
        }
        quizStartPreparationRef.current = false;
        setIsPreparingQuizPool(false);
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          showMessage(t("inventory.error.operationFailed"), "error");
        }
      });
      return;
    }

    quizStartPreparationRef.current = false;
    setSelectedCount(count);
    setAwardedChestTier(null);
    runQuizViewTransition(() => {
      buildDeck(selectedLanguage, count, {
        preparedPool,
        deferPhase: quizFlowTest,
      });

      if (quizFlowTest) {
        const simulatedStreak = Math.max(maxStreak, 5);
        const simulatedRankUp = stats.nextRank;

        setMaxStreak(simulatedStreak);
        setAwardedChestTier(
          getChestTierByCount(count) ?? getChestTierByCount(10) ?? null,
        );

        if (simulatedRankUp) {
          setPendingRankUpFromRank(stats.rank);
          setPendingRankUp(simulatedRankUp);
          setRankUpReturn("result");
        }

        setQuizCompletionNextPhase(
          getQuizStreakRewardPoints(simulatedStreak) > 0
            ? "streak-reward"
            : simulatedRankUp
              ? "rank-up"
              : "result-pending",
        );
        setPhase("quiz-completion");
      }
    });
  }

  async function handleTextSubmit(rawAnswer: string) {
    if (showingAnswer || isAiValidating) return;

    const item = deck[currentIndex];
    if (item.questionType !== "text") return;

    const question = item.question;
    const isDirectlyCorrect = isAnswerSimilarEnough(rawAnswer, question.correctAnswer);

    if (isDirectlyCorrect) {
      handleAnswer(rawAnswer, true);
      return;
    }

    setIsAiValidating(true);

    const promptContext = [
      getCardTranslation(item.card, locale),
      item.card.examples[0]?.sentence,
    ]
      .filter(Boolean)
      .join(" — ");

    try {
      const result = await aiValidateTextAnswer({
        userAnswer: rawAnswer,
        correctAnswers: [question.correctAnswer],
        sourceAnswers: getCardTranslationMeanings(item.card, locale),
        targetLanguage: item.card.language,
        sourceLanguage: locale,
        promptContext,
      });

      if (result.errorCode) {
        setLimitError(result.errorCode);
        setIsAiValidating(false);
        return;
      }

      handleAnswer(rawAnswer, result.accepted);
    } catch {
      handleAnswer(rawAnswer, false);
    } finally {
      setIsAiValidating(false);
    }
  }

  async function handleSentenceCompletionAnswer(answer: string, isCorrectOption: boolean) {
    if (showingAnswer || isAiValidating) return;

    const item = deck[currentIndex];
    if (item.questionType !== "sentence-completion") return;

    if (isCorrectOption) {
      handleAnswer(answer, true);
      return;
    }

    const { question } = item;
    setAiValidatingSentenceAnswer(answer);
    setIsAiValidating(true);

    try {
      const result = await aiValidateTextAnswer({
        validationKind: "sentence_completion",
        userAnswer: answer,
        correctAnswers: [question.correctAnswer],
        sourceAnswers: getCardTranslationMeanings(item.card, locale),
        targetLanguage: item.card.language,
        sourceLanguage: locale,
        promptContext: [
          `Sentence with blank: ${question.sentenceWithBlank}`,
          `Canonical completed sentence: ${completeSentence(question.sentenceWithBlank, question.correctAnswer)}`,
          `User completed sentence: ${completeSentence(question.sentenceWithBlank, answer)}`,
        ].join("\n"),
      });

      // A quota, network, or model failure is intentionally counted as incorrect.
      handleAnswer(answer, result.accepted);
    } catch {
      handleAnswer(answer, false);
    } finally {
      setIsAiValidating(false);
      setAiValidatingSentenceAnswer(null);
    }
  }

  const finishBonusRewardFlow = useCallback(() => {
    if (
      bonusRewardFlowCompletedRef.current ||
      !bonusRewardServerSettledRef.current ||
      !bonusPointFlightDoneRef.current ||
      !bonusGemFlightDoneRef.current
    ) {
      return;
    }

    if (bonusRewardAutoAdvanceTimeoutRef.current !== null) {
      window.clearTimeout(bonusRewardAutoAdvanceTimeoutRef.current);
      bonusRewardAutoAdvanceTimeoutRef.current = null;
    }
    bonusRewardFlowCompletedRef.current = true;
    setBonusRewardHudExitVisible(true);
    if (bonusRewardHudExitTimeoutRef.current !== null) {
      window.clearTimeout(bonusRewardHudExitTimeoutRef.current);
    }
    bonusRewardHudExitTimeoutRef.current = window.setTimeout(() => {
      bonusRewardHudExitTimeoutRef.current = null;
      setBonusRewardHudExitVisible(false);
    }, QUIZ_FLOW_TRANSITION_DURATION_MS);
    setBonusFlightActive(false);
    // Rank reconciliation is background work here. It must not hold the
    // bonus-reward overlay open while the answer/reward write settles.
    deferPendingRankCheck();
    void refreshStats();
    refreshLeaderboardPositions();
    if (pendingStreak) {
      transitionToStreakCelebration();
      return;
    }
    advanceQuizRef.current({ skipRankUpCheck: true });
  }, [deferPendingRankCheck, pendingStreak, refreshStats, transitionToStreakCelebration]);

  function scheduleBonusRewardFlowWatchdog(requestId: number, delayMs: number) {
    if (bonusRewardAutoAdvanceTimeoutRef.current !== null) {
      window.clearTimeout(bonusRewardAutoAdvanceTimeoutRef.current);
    }

    bonusRewardAutoAdvanceTimeoutRef.current = window.setTimeout(() => {
      bonusRewardAutoAdvanceTimeoutRef.current = null;
      if (
        requestId !== bonusRewardRequestRef.current ||
        bonusRewardFlowCompletedRef.current
      ) {
        return;
      }

      // WebViews can drop animation callbacks and requests can stall. Neither
      // is allowed to strand the learner on the collected-reward overlay.
      bonusRewardServerSettledRef.current = true;
      bonusPointFlightDoneRef.current = true;
      bonusGemFlightDoneRef.current = true;
      finishBonusGemDisplay(bonusGemFinalBalancesRef.current);
      finishBonusRewardFlow();
    }, delayMs);
  }

  function handleBonusRewardCollect() {
    if (bonusRewardClaimedRef.current) return;

    const item = deck[currentIndex];
    if (!item || !isBonusQuizItem(item) || !showingAnswer || lastAnswerCorrect !== true) return;

    bonusRewardClaimedRef.current = true;
    bonusRewardServerSettledRef.current = false;
    setBonusFlightActive(true);
    setBonusRewardReady(false);
    setBonusPointFlightEnabled(false);
    setBonusGemRewards([]);
    bonusPointFlightDoneRef.current = false;
    // Keep the flow open until the server tells us whether this reward has
    // gems. If gems are awarded, their scatter and HUD pulse must finish too.
    bonusGemFlightDoneRef.current = false;
    bonusRewardFlowCompletedRef.current = false;
    const rewardRequestId = ++bonusRewardRequestRef.current;
    scheduleBonusRewardFlowWatchdog(rewardRequestId, BONUS_REWARD_REQUEST_FALLBACK_MS);

    if (quizSessionId) {
      void awardQuizBonusPoints(quizSessionId, item.bonusId)
        .then((result) => {
          if (rewardRequestId !== bonusRewardRequestRef.current) return;

          const awarded = result.success && result.awarded === true;
          const rewards = awarded ? result.gemRewards ?? [] : [];
          bonusRewardServerSettledRef.current = true;
          const awardedPoints = result.points ?? 0;
          if (awarded && awardedPoints > 0) {
            setBonusPointsAwarded((current) => current + awardedPoints);
          }

          if (result.balances) {
            bonusGemFinalBalancesRef.current = result.balances;
            prepareBonusGemDisplay(result.balances, rewards);
            updateProfileField({
              blueGems: result.balances.blue,
              greenGems: result.balances.green,
              purpleGems: result.balances.purple,
            });
          }

          // The visual flow may already have advanced. Do not write late
          // reward-response state into the next question or reopen the
          // reward scatter after the reveal has closed.
          if (bonusRewardFlowCompletedRef.current) {
            void refreshStats();
            return;
          }

          scheduleBonusRewardFlowWatchdog(rewardRequestId, BONUS_REWARD_FLIGHT_FALLBACK_MS);

          if (!awarded && result.success) {
            bonusPointFlightDoneRef.current = true;
          }
          bonusGemFlightDoneRef.current = rewards.length === 0;
          setBonusGemRewards(rewards);
          setBonusPointFlightEnabled(!result.success || awarded);
          setBonusRewardReady(true);

          if (!awarded && result.success) {
            finishBonusRewardFlow();
          } else if (rewards.length === 0 && bonusPointFlightDoneRef.current) {
            finishBonusRewardFlow();
          }
        })
        .catch(() => {
          if (rewardRequestId !== bonusRewardRequestRef.current) return;
          bonusRewardServerSettledRef.current = true;

          if (bonusRewardFlowCompletedRef.current) {
            void refreshStats();
            return;
          }

          scheduleBonusRewardFlowWatchdog(rewardRequestId, BONUS_REWARD_FLIGHT_FALLBACK_MS);

          const pointFlightWasDone = bonusPointFlightDoneRef.current;
          bonusPointFlightDoneRef.current = pointFlightWasDone;
          bonusGemFlightDoneRef.current = true;
          setBonusPointFlightEnabled(true);
          setBonusRewardReady(true);
          if (pointFlightWasDone) finishBonusRewardFlow();
        });
    } else {
      bonusRewardServerSettledRef.current = true;
      bonusPointFlightDoneRef.current = false;
      bonusGemFlightDoneRef.current = true;
      setBonusPointFlightEnabled(true);
      setBonusRewardReady(true);
      scheduleBonusRewardFlowWatchdog(rewardRequestId, BONUS_REWARD_FLIGHT_FALLBACK_MS);
    }
  }

  function handleBonusAnswer(answer: string, isCorrect: boolean) {
    if (showingAnswer) return;

    const item = deck[currentIndex];
    if (!item || !isBonusQuizItem(item)) return;

    requireAuthAction(
      () => {
        const nextStreak = isCorrect ? streak + 1 : 0;
        const correctAnswerFeedbackDurationMs = isCorrect
          ? getCorrectAnswerFeedbackDurationMs(nextStreak)
          : QUIZ_BUTTON_FEEDBACK_DURATION_MS;

        flushSync(() => {
          setCorrectAnswerAnimationDurationMs(correctAnswerFeedbackDurationMs);
          setShowingAnswer(true);
          setTextResult(isCorrect ? "correct" : "incorrect");
          setLastAnswerCorrect(isCorrect);
          setLastAnswer(answer);
        });

        setResults((current) => ({
          ...current,
          bonusCorrect: (current.bonusCorrect ?? 0) + (isCorrect ? 1 : 0),
          bonusIncorrect: (current.bonusIncorrect ?? 0) + (isCorrect ? 0 : 1),
        }));
        setStreak(nextStreak);
        setMaxStreak((current) => Math.max(current, nextStreak));

        if (isCorrect) {
          rankCheckNeededRef.current = true;
          setBonusFlightActive(false);
          setBonusRewardRevealVisible(false);
          setBonusRewardReady(false);
          setBonusPointFlightEnabled(false);
          setBonusGemRewards([]);
          bonusPointFlightDoneRef.current = true;
          bonusGemFlightDoneRef.current = true;
          bonusRewardFlowCompletedRef.current = false;
          bonusRewardClaimedRef.current = false;
          bonusRewardServerSettledRef.current = true;
          const bonusRevealDelay = item.bonusQuestion.kind === "matching"
            ? 0
            : correctAnswerFeedbackDurationMs;
          const revealBonusReward = () => {
            bonusRewardRevealTimeoutRef.current = null;
            if (correctAnswerAnimationCompletionRef.current === revealBonusReward) {
              correctAnswerAnimationCompletionRef.current = null;
            }
            runQuizViewTransition(() => setBonusRewardRevealVisible(true));
          };
          bonusRewardRevealTimeoutRef.current = window.setTimeout(
            revealBonusReward,
            bonusRevealDelay > 0
              ? bonusRevealDelay + QUIZ_CORRECT_ANIMATION_FALLBACK_BUFFER_MS
              : bonusRevealDelay,
          );
          if (bonusRevealDelay > 0) {
            correctAnswerAnimationCompletionRef.current = revealBonusReward;
          }
        }

        playQuizAnswerPressSound(
          isCorrect,
          getCorrectAnswerPlaybackRate(nextStreak),
        );
        vibrate(isCorrect ? "correct" : "incorrect");

        if (nextStreak > 0 && nextStreak % 5 === 0) {
          setPendingStreak(true);
        }
      },
      { nextPath: `/learn?mode=${mode}` },
    );
  }

  function handleSkip() {
    if (showingAnswer || isAiValidating) return;

    const item = deck[currentIndex];
    if (!item) return;

    // Skipping follows the normal incorrect-answer path but deliberately
    // bypasses text/sentence AI validation.
    clearNormalAnswerAdvance();
    handleAnswer("", false);
  }

  async function handleAnswer(answer: string, isCorrect: boolean) {
    if (showingAnswer) return;

    const item = deck[currentIndex];
    if (!item) return;
    if (isBonusQuizItem(item)) {
      handleBonusAnswer(answer, isCorrect);
      return;
    }
    const correctAnswer = item.questionType === "group"
      ? item.question.options.find(
          (option) => option.card.id === item.question.correctOptionId,
        )?.card.term ?? ""
      : item.question.correctAnswer;
    const answerFeedbackPlayedOnPress = quizPresentationMode === "classic"
      && answer.trim().length > 0 && [
      "choice",
      "group",
      "listening",
      "definition",
      "true-false",
    ].includes(item.questionType);

    const persistAnswer = () => {
      if (deferredRecordTimeoutRef.current !== null) {
        window.clearTimeout(deferredRecordTimeoutRef.current);
      }
      pendingAnswerWritesRef.current += 1;
      setPendingAnswerWrites(pendingAnswerWritesRef.current);
      deferredRecordTimeoutRef.current = window.setTimeout(() => {
        void recordAnswer({
          cardId: item.card.id,
          selectedAnswer: answer,
          correctAnswer,
          isCorrect,
          mode,
        }).catch((error: unknown) => {
          if (error instanceof InventoryActionError && error.errorCode) {
            setLimitError(error.errorCode);
          }
        }).finally(() => {
          pendingAnswerWritesRef.current = Math.max(0, pendingAnswerWritesRef.current - 1);
          setPendingAnswerWrites(pendingAnswerWritesRef.current);
        });
        deferredRecordTimeoutRef.current = null;
      }, 0);
    };

    if (item.willLearn && isCorrect) {
      const learnedLimit = PLAN_LIMITS[effectivePlan].learnedCards;

      if (effectivePlan === "free" && typeof learnedLimit === "number") {
        const learnedCount = cards.filter(
          (card) => card.status === "learned",
        ).length;

        if (learnedCount >= learnedLimit) {
          const nextResults: QuizResult = {
            correct: [...results.correct, item.card],
            incorrect: results.incorrect,
            learned: results.learned,
            bonusCorrect: results.bonusCorrect,
            bonusIncorrect: results.bonusIncorrect,
          };

          if (!answerFeedbackPlayedOnPress) {
            playSoundEffect("correct");
            vibrate("correct");
          }
          setResults(nextResults);
          setLimitError("free_learned_card_limit");
          queueAutoAdvance(nextResults);
          return;
        }
      }
    }

    requireAuthAction(
      () => {
        const willLearn = item.willLearn && isCorrect;
        const nextStreak = isCorrect ? streak + 1 : 0;
        // Text answers have no answer-button feedback animation to wait for.
        // Once validation accepts the answer, move into the normal transition
        // immediately; the streak-based delay remains for button questions.
        const correctAnswerFeedbackDurationMs = quizPresentationMode === "easy"
          ? 0
          :
          item.questionType === "text"
            ? isCorrect
              ? 0
              : QUIZ_BUTTON_FEEDBACK_DURATION_MS
            : isCorrect
              ? getCorrectAnswerFeedbackDurationMs(nextStreak)
              : QUIZ_BUTTON_FEEDBACK_DURATION_MS;
        const correctButtonAnimationDurationMs =
          item.questionType === "text"
            ? QUIZ_BUTTON_FEEDBACK_DURATION_MS
            : correctAnswerFeedbackDurationMs;

        flushSync(() => {
          setCorrectAnswerAnimationDurationMs(correctButtonAnimationDurationMs);
          setShowingAnswer(true);
          setTextResult(isCorrect ? "correct" : "incorrect");
          setLastAnswerCorrect(isCorrect);
          setLastAnswer(answer);
        });

        const cardProgressCompletion = startCardProgressFeedback(
          item,
          isCorrect,
          correctAnswerFeedbackDurationMs,
        );
        const showCardProgress = Boolean(cardProgressCompletion);
        if (cardProgressCompletion) {
          correctAnswerAnimationCompletionRef.current = cardProgressCompletion;
        }

        if (!answerFeedbackPlayedOnPress) {
          playQuizAnswerPressSound(
            isCorrect,
            item.questionType === "text"
              ? 1
              : getCorrectAnswerPlaybackRate(nextStreak),
          );
          vibrate(isCorrect ? "correct" : "incorrect");
        }

        const nextResults: QuizResult = {
          correct: isCorrect
            ? [...results.correct, item.card]
            : results.correct,
          incorrect: !isCorrect
            ? [...results.incorrect, item.card]
            : results.incorrect,
          learned: willLearn
            ? [...results.learned, item.card]
            : results.learned,
          bonusCorrect: results.bonusCorrect,
          bonusIncorrect: results.bonusIncorrect,
        };
        setResults((current) => ({
          correct: isCorrect
            ? [...current.correct, item.card]
            : current.correct,
          incorrect: !isCorrect
            ? [...current.incorrect, item.card]
            : current.incorrect,
          learned: willLearn
            ? [...current.learned, item.card]
            : current.learned,
        }));

        const isNormalQuestionLearnedSimulation =
          normalQuestionType !== null &&
          currentIndex >= Math.max(0, deck.length - 2);
        const shouldShowLearnedCelebration =
          willLearn || (isNormalQuestionLearnedSimulation && isCorrect);

        if (shouldShowLearnedCelebration) {
          if (willLearn) {
            rankCheckNeededRef.current = true;
          }
          setLastLearned(item.card);
          setCelebrationBasePoints(stats.totalPoints);
        }

        setStreak(nextStreak);
        setMaxStreak((current) => Math.max(current, nextStreak));
        const shouldShowStreak = nextStreak > 0 && nextStreak % 5 === 0;
        if (shouldShowStreak) {
          setPendingStreak(true);
        }

        if (quizPresentationMode === "easy") {
          persistAnswer();
          if (cardProgressCompletion) {
            cardProgressCompletion();
          } else if (shouldShowStreak && !willLearn && !isNormalQuestionLearnedSimulation) {
            transitionToStreakCelebration();
          } else {
            advanceQuizRef.current({
              resultsOverride: nextResults,
              lastLearnedOverride: shouldShowLearnedCelebration ? item.card : null,
            });
          }
          return;
        }

        if (!showCardProgress && isCorrect) {
          clearNormalAnswerAdvance();
          let answerAdvanceCompleted = false;
          const advanceAfterCorrectFeedback = () => {
            if (answerAdvanceCompleted) return;
            answerAdvanceCompleted = true;
            // The animation event and fallback timer are two completion
            // signals for one answer. Whichever wins must cancel the other;
            // otherwise learned-card review can advance twice and start the
            // next transition from a question that was never actually seen.
            clearNormalAnswerAdvance();
            if (correctAnswerFeedbackDurationMs === 0) {
              clearQuizAnswerFeedbackAnimation();
            }
            // Keep the streak screen after answer feedback. A learned card
            // first goes through its own celebration and hands off below.
            if (shouldShowStreak && !willLearn && !isNormalQuestionLearnedSimulation) {
              transitionToStreakCelebration();
              return;
            }
            // The answer write is intentionally independent from the visual
            // flow. Advance through the latest quiz handler as soon as answer
            // feedback settles so a slow persistence/stats request cannot
            // delay the learned-card celebration.
            advanceQuizRef.current();
          };

          if (item.questionType !== "text") {
            correctAnswerAnimationCompletionRef.current = advanceAfterCorrectFeedback;
          }
          normalAnswerAdvanceTimeoutRef.current = window.setTimeout(
            advanceAfterCorrectFeedback,
            item.questionType === "text"
              ? correctAnswerFeedbackDurationMs
              : correctAnswerFeedbackDurationMs + QUIZ_CORRECT_ANIMATION_FALLBACK_BUFFER_MS,
          );
        }

        persistAnswer();
      },
      {
        nextPath: `/learn?mode=${mode}`,
      },
    );
  }

  function handlePracticeSwipe(isCorrect: boolean) {
    if (showingAnswer) return;
    const item = deck[currentIndex];
    if (!item || isBonusQuizItem(item)) return;
    nextQuizTransitionDirectionRef.current = isCorrect ? "reverse" : "forward";

    if (
      quizPresentationMode === "easy" &&
      mode === "active" &&
      isCorrect &&
      item.willLearn
    ) {
      const candidate: EasyLearningCandidate = {
        card: item.card,
        inventoryCard: item.inventoryCard,
        source: "pending",
      };
      const pending = easyLearningQueueRef.current;
      if (!pending.some(({ card }) => card.id === item.card.id)) {
        pending.push(candidate);
      }
      playQuizAnswerPressSound(true, getCorrectAnswerPlaybackRate(streak + 1));
      vibrate("correct");

      if (pending.length >= EASY_LEARNING_BATCH_SIZE) {
        beginEasyLearningBatch(pending);
      } else {
        advanceQuizRef.current({ bypassCelebration: true, lastLearnedOverride: null });
      }
      return;
    }

    const correctAnswer = item.questionType === "group"
      ? item.question.options.find(
          (option) => option.card.id === item.question.correctOptionId,
        )?.card.term ?? ""
      : item.question.correctAnswer;
    void handleAnswer(isCorrect ? correctAnswer : "", isCorrect);
  }

  const handleEasyLearningComplete = useCallback((outcomes: Array<{
    termId: string;
    meaningId: string;
    correct: boolean;
  }>) => {
    const question = easyLearningQuestion;
    if (!question) return;

    const candidateByPairId = new Map(
      question.pairs.map((pair) => [
        pair.id,
        easyLearningCandidates.find(({ card }) => card.id === pair.cardId),
      ]),
    );
    const learnedLimit = PLAN_LIMITS[effectivePlan].learnedCards;
    let learnedSlots = effectivePlan === "free" && typeof learnedLimit === "number"
      ? Math.max(0, learnedLimit - cards.filter((card) => card.status === "learned").length)
      : Number.POSITIVE_INFINITY;
    let hitStreakMilestone = false;
    let nextStreak = streak;
    const newlyLearned: VocabularyCard[] = [];
    const answerWrites: Array<{
      cardId: string;
      selectedAnswer: string;
      correctAnswer: string;
      isCorrect: boolean;
      mode: PracticeMode;
    }> = [];
    let limitReached = false;
    let nextResults = results;

    for (const outcome of outcomes) {
      const termPair = question.pairs.find((pair) => pair.id === outcome.termId);
      const selectedMeaningPair = question.pairs.find((pair) => pair.id === outcome.meaningId);
      const candidate = candidateByPairId.get(outcome.termId);
      if (!termPair || !candidate) continue;

      const isCorrect = outcome.correct && outcome.termId === outcome.meaningId;
      nextResults = {
        ...nextResults,
        correct: isCorrect ? [...nextResults.correct, candidate.card] : nextResults.correct,
        incorrect: !isCorrect ? [...nextResults.incorrect, candidate.card] : nextResults.incorrect,
      };
      if (!isCorrect) {
        easyLearningWrongCardIdsRef.current.add(candidate.card.id);
      }

      if (isCorrect) {
        const previousStreakBucket = Math.floor(nextStreak / 5);
        nextStreak += 1;
        if (Math.floor(nextStreak / 5) > previousStreakBucket) hitStreakMilestone = true;
      } else {
        nextStreak = 0;
      }

      const inventoryCard = candidate.inventoryCard;
      if (!inventoryCard || inventoryCard.status !== "active") continue;

      const willLearn = isCorrect
        && inventoryCard.correctCount + 1 >= getTierRequirement(candidate.card.tier);
      if (willLearn && learnedSlots <= 0) {
        limitReached = true;
        continue;
      }
      if (willLearn) {
        learnedSlots -= 1;
        newlyLearned.push(candidate.card);
        nextResults = { ...nextResults, learned: [...nextResults.learned, candidate.card] };
      }
      answerWrites.push({
        cardId: inventoryCard.cardId,
        selectedAnswer: isCorrect ? termPair.meaning : selectedMeaningPair?.meaning ?? "",
        correctAnswer: termPair.meaning,
        isCorrect,
        mode: "active",
      });
    }

    setResults(nextResults);
    setStreak(nextStreak);
    setMaxStreak((current) => Math.max(current, nextStreak));
    setPendingStreak(hitStreakMilestone);
    if (limitReached) setLimitError("free_learned_card_limit");
    if (newlyLearned.length > 0) rankCheckNeededRef.current = true;

    if (answerWrites.length > 0) {
      pendingAnswerWritesRef.current += answerWrites.length;
      setPendingAnswerWrites(pendingAnswerWritesRef.current);
      void (async () => {
        for (const answer of answerWrites) {
          try {
            await recordAnswer(answer);
          } catch (error) {
            if (error instanceof InventoryActionError && error.errorCode) {
              setLimitError(error.errorCode);
            }
          } finally {
            pendingAnswerWritesRef.current = Math.max(0, pendingAnswerWritesRef.current - 1);
            setPendingAnswerWrites(pendingAnswerWritesRef.current);
          }
        }
      })();
    }

    setEasyLearningCelebrationCards(newlyLearned);
    setEasyLearningCelebrationIndex(0);
    const resumeAfterBatch = () => {
      if (newlyLearned[0]) {
        runQuizViewTransitionRef.current(() => {
          setEasyLearningQuestion(null);
          setEasyLearningCandidates([]);
          setLastLearned(newlyLearned[0]!);
          setCelebrationBasePoints(stats.totalPoints);
          setPhase("celebration");
        });
      } else if (hitStreakMilestone) {
        runQuizViewTransitionRef.current(() => {
          setEasyLearningQuestion(null);
          setEasyLearningCandidates([]);
          setPendingStreak(false);
          setPhase("streak-celebration");
        });
      } else {
        setEasyLearningQuestion(null);
        setEasyLearningCandidates([]);
        advanceQuizRef.current({
          bypassCelebration: true,
          lastLearnedOverride: null,
          resultsOverride: nextResults,
          skipRankUpCheck: true,
        });
      }
    };

    if (limitReached) {
      easyLearningAfterLimitCloseRef.current = resumeAfterBatch;
      return;
    }
    resumeAfterBatch();
  }, [cards, easyLearningCandidates, easyLearningQuestion, effectivePlan, recordAnswer, results, stats.totalPoints, streak]);

  function completeCardProgressReveal() {
    const shouldShowStreak = pendingStreak;
    if (shouldShowStreak) {
      runQuizViewTransition(() => {
        clearCardProgressFeedback();
        setPendingStreak(false);
        setPhase("streak-celebration");
      });
      return;
    }

    // Keep the correct-answer screen mounted until advanceQuiz starts the
    // transition. Clearing it first would expose the previous question for a
    // frame and make the next transition start from that stale UI.
    advanceQuiz();
  }

  function handleNext() {
    const wrongAnswerFeedbackOpen = showingAnswer && lastAnswerCorrect === false;

    if (cardProgressFeedback) {
      completeCardProgressReveal();
      return;
    }
    if ((pendingStreak || bonusFlightActive) && !wrongAnswerFeedbackOpen) return;
    clearNormalAnswerAdvance();
    clearCardProgressFeedback();
    advanceQuiz();
  }

  function deferPendingRankCheck() {
    if (!rankCheckNeededRef.current || rankCheckInFlightRef.current) return;

    const previousRank = quizStartRankRef.current;
    if (!previousRank) {
      rankCheckNeededRef.current = false;
      return;
    }

    // The learned-card screen must not remain mounted while the answer write
    // and rank refresh finish. Keep that work alive in the background and
    // queue the rank-up for the existing end-of-quiz gate.
    rankCheckNeededRef.current = false;
    rankCheckInFlightRef.current = true;

    void (async () => {
      try {
        while (pendingAnswerWritesRef.current > 0) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 16));
        }

        await refreshStats();
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));

        const currentRank = statsRef.current.rank;
        if (currentRank.minPoints > previousRank.minPoints) {
          setPendingRankUpFromRank(previousRank);
          setPendingRankUp(currentRank);
          setRankUpReturn("result");
          quizStartRankRef.current = currentRank;
        }
      } catch {
        // A background rank refresh must never hold the learner between
        // screens. The next regular refresh can reconcile the rank later.
      } finally {
        rankCheckInFlightRef.current = false;
      }
    })();
  }

  function handleContinueFromCelebration() {
    const nextCelebrationIndex = easyLearningCelebrationIndex + 1;
    const nextCelebrationCard = easyLearningCelebrationCards[nextCelebrationIndex];
    if (nextCelebrationCard) {
      runQuizViewTransition(() => {
        setEasyLearningCelebrationIndex(nextCelebrationIndex);
        setLastLearned(nextCelebrationCard);
        setCelebrationBasePoints(stats.totalPoints);
        setPhase("celebration");
      });
      return;
    }

    if (easyLearningCelebrationCards.length > 0) {
      setEasyLearningCelebrationCards([]);
      setEasyLearningCelebrationIndex(0);
    }
    deferPendingRankCheck();

    if (pendingStreak) {
      runQuizViewTransition(() => {
        // The learned-card screen has already been shown. Clear its marker
        // before mounting streak so it cannot reopen after the streak ends.
        setLastLearned(null);
        setCelebrationBasePoints(null);
        setPendingStreak(false);
        setPhase("streak-celebration");
      });
      return;
    }
    advanceQuiz({ bypassCelebration: true, skipRankUpCheck: true });
  }

  function handleRestart(destination: "count" | "quiz-type" = "count") {
    // Restarting from the result motivation screen is a new quiz session, not
    // a continuation of the completed one. Clear every session-owned value
    // before showing the requested setup screen so stale results, deck items, answer
    // feedback, reward state, or completion markers cannot leak into the next
    // quiz.
    clearCardProgressFeedback();
    clearNormalAnswerAdvance();
    if (autoAdvanceTimeoutRef.current !== null) {
      window.clearTimeout(autoAdvanceTimeoutRef.current);
      autoAdvanceTimeoutRef.current = null;
    }
    if (bonusRewardRevealTimeoutRef.current !== null) {
      window.clearTimeout(bonusRewardRevealTimeoutRef.current);
      bonusRewardRevealTimeoutRef.current = null;
    }
    if (bonusRewardAutoAdvanceTimeoutRef.current !== null) {
      window.clearTimeout(bonusRewardAutoAdvanceTimeoutRef.current);
      bonusRewardAutoAdvanceTimeoutRef.current = null;
    }
    if (bonusRewardHudExitTimeoutRef.current !== null) {
      window.clearTimeout(bonusRewardHudExitTimeoutRef.current);
      bonusRewardHudExitTimeoutRef.current = null;
    }
    if (deferredRecordTimeoutRef.current !== null) {
      window.clearTimeout(deferredRecordTimeoutRef.current);
      deferredRecordTimeoutRef.current = null;
    }

    bonusDeckTokenRef.current += 1;
    bonusRewardRequestRef.current += 1;
    currentIndexRef.current = 0;
    wordRepetitionCompletedRef.current = true;
    redirectStartedRef.current = false;
    correctAnswerAnimationCompletionRef.current = null;
    pendingAnswerWritesRef.current = 0;
    pendingAdvanceRef.current = null;
    rankCheckInFlightRef.current = false;
    rankCheckNeededRef.current = false;
    awardedStreakSessionRef.current = null;
    quizStartedAtRef.current = null;
    quizStartRankRef.current = statsRef.current.rank;
    quizBasePointsRef.current = statsRef.current.totalPoints;
    quizResultPointsBaseRef.current = user?.profile.quizResultPoints ?? 0;
    bonusPointFlightDoneRef.current = true;
    bonusGemFlightDoneRef.current = true;
    bonusGemFinalBalancesRef.current = null;
    bonusRewardFlowCompletedRef.current = false;
    bonusRewardClaimedRef.current = false;
    bonusRewardServerSettledRef.current = true;

    setDeck([]);
    setCurrentIndex(0);
    setWordRepetitionCards([]);
    setWordRepetitionIndex(0);
    setShowingAnswer(false);
    setTextAnswer("");
    setTextResult("idle");
    setLastAnswerCorrect(null);
    setLastAnswer(null);
    setResults({
      correct: [],
      incorrect: [],
      learned: [],
      bonusCorrect: 0,
      bonusIncorrect: 0,
    });
    easyLearningQueueRef.current = [];
    easyLearningWrongCardIdsRef.current = new Set();
    easyLearningAfterLimitCloseRef.current = null;
    setEasyLearningQuestion(null);
    setEasyLearningCandidates([]);
    setEasyLearningCelebrationCards([]);
    setEasyLearningCelebrationIndex(0);
    setLastLearned(null);
    setLimitError(null);
    setCelebrationBasePoints(null);
    setIsAiValidating(false);
    setAiValidatingSentenceAnswer(null);
    setStreak(0);
    setMaxStreak(0);
    setStreakGemRewards([]);
    setStreakGemBalances(null);
    setCorrectAnswerAnimationDurationMs(QUIZ_BUTTON_FEEDBACK_DURATION_MS);
    setQuizSessionId(null);
    setQuizDurationSeconds(null);
    setBonusPointsAwarded(0);
    setBonusPointsDisplayed(0);
    setBonusScorePulse(0);
    setPendingAnswerWrites(0);
    setPendingChestAward(false);
    setRerollingQuestion(false);
    setPendingRankUp(null);
    setPendingRankUpFromRank(null);
    setRankUpReturn(null);
    setPendingStreak(false);
    setSelectedCount(null);
    setChestOpened(false);
    setAwardedChestTier(null);
    setChestCelebrationNextPhase(null);
    setQuizCompletionNextPhase("result-pending");
    setQuizCompletionTestNextIndex(null);
    setResultMessageOnResult(false);
    setBonusFlightActive(false);
    setBonusRewardHudExitVisible(false);
    setBonusRewardRevealVisible(false);
    setBonusRewardReady(false);
    setBonusPointFlightEnabled(false);
    setBonusGemRewards([]);
    setBonusPointsDisplayed(0);
    setBonusScorePulse(0);
    setIsPreparingQuizPool(true);
    setPhase(destination);
  }

  function handleExit() {
    if (phase === "result") {
      markQuizReturnToLanding();
    }
    navigateWithRouteTransition(() => router.push("/"));
  }

  function handleChestComplete() {
    if (chestOpened) {
      setPhase(getQuizStreakRewardPoints(maxStreak) > 0 ? "streak-reward" : "result-pending");
      return;
    }

    setChestOpened(true);
    setPhase(getQuizStreakRewardPoints(maxStreak) > 0 ? "streak-reward" : "result-pending");
  }

  function handleStreakRewardPress() {
    if (quizFlowTest || !user || !quizSessionId) return;
    if (awardedStreakSessionRef.current === quizSessionId) return;

    const rewardableStreak = getRewardableQuizStreak(maxStreak);
    const streakPoints = getQuizStreakRewardPoints(maxStreak);
    if (rewardableStreak <= 0 || streakPoints <= 0) return;

    // Claim is locked before starting either request so a touch/key repeat can
    // never award the same quiz session twice. Neither request participates in
    // the visual transition; the result screen is allowed to continue while
    // the server settles both idempotent claims in the background.
    awardedStreakSessionRef.current = quizSessionId;
    setStreakGemRewards([]);
    setStreakGemBalances(null);
    updateProfileField({
      streakPoints: (user.profile.streakPoints ?? 0) + streakPoints,
    });

    const streakRewardRequest = awardQuizStreakPoints(quizSessionId, maxStreak);
    const gemRewardRequest = awardProgressGemRewardAction({
      source: "quiz-streak",
      claimKey: `quiz-streak:${quizSessionId}`,
      streak: maxStreak,
    });

    // Keep the two idempotent server claims independent. A slow streak-points
    // response must not prevent the gem HUD/scatter from receiving its own
    // already-completed response.
    void Promise.allSettled([streakRewardRequest, gemRewardRequest]).then(async ([streakOutcome, gemOutcome]) => {
      const streakSucceeded = streakOutcome.status === "fulfilled" && streakOutcome.value.success;
      const gemSucceeded = gemOutcome.status === "fulfilled" && gemOutcome.value.success;

      if (gemOutcome.status === "fulfilled") {
        const gemResult = gemOutcome.value;
        const rewards = gemResult.success && gemResult.awarded
          ? gemResult.rewards ?? []
          : [];
        setStreakGemRewards(rewards);
        setStreakGemBalances(gemResult.success ? gemResult.balances ?? null : null);

        if (gemResult.success && gemResult.balances) {
          updateProfileField({
            blueGems: gemResult.balances.blue,
            greenGems: gemResult.balances.green,
            purpleGems: gemResult.balances.purple,
          });
        }
      }

      if (streakSucceeded || gemSucceeded) {
        await refreshStats();
        refreshLeaderboardPositions();
      }
    });
  }

  function handleStreakRewardComplete() {
    runQuizViewTransition(
      () => {
        // The streak reward is an intermediate step in the normal result
        // flow. Keep the achievement-card message queued for the result
        // screen instead of falling through to the summary directly.
        setResultMessageOnResult(true);
        setPhase("result-pending");
      },
      { delayIncomingMs: QUIZ_FLOW_INCOMING_DELAY_MS },
    );
  }

  function handleQuizCompletionComplete() {
    if (quizCompletionTestNextIndex !== null) {
      const nextIndex = quizCompletionTestNextIndex;
      setQuizCompletionTestNextIndex(null);
      runQuizViewTransition(() => {
        currentIndexRef.current = nextIndex;
        setCurrentIndex(nextIndex);
        setBonusRewardRevealVisible(false);
        resetQuestionUi();
        setPhase("quiz");
      });
      return;
    }

    if (quizCompletionNextPhase === "streak-reward") {
      runQuizViewTransition(
        () => setPhase("streak-reward"),
        { delayIncomingMs: QUIZ_FLOW_INCOMING_DELAY_MS },
      );
      return;
    }

    if (quizCompletionNextPhase === "rank-up" && pendingRankUp) {
      if (!quizFlowTest) {
        announceQuizRankUp(pendingRankUp);
      }
      setResultMessageOnResult(true);
      setRankUpReturn("result");
      runQuizViewTransition(
        () => setPhase("rank-up"),
        { delayIncomingMs: QUIZ_FLOW_INCOMING_DELAY_MS },
      );
      return;
    }

    if (quizCompletionNextPhase === "result-pending") {
      runQuizViewTransition(
        () => {
          setResultMessageOnResult(true);
          setPhase("result-pending");
        },
        { delayIncomingMs: QUIZ_FLOW_INCOMING_DELAY_MS },
      );
      return;
    }

    runQuizViewTransition(
      () => setPhase("result-pending"),
      { delayIncomingMs: QUIZ_FLOW_INCOMING_DELAY_MS },
    );
  }

  function handleResultChestFlowComplete() {
    const wasAutoStartedWithoutCount = selectedCount === null;

    if (awardedChestTier) {
      setChestOpened(true);
    }
    setAwardedChestTier(null);
    if (mode === "learned") {
      setSelectedCount(null);
    }

    // When fewer than the minimum number of cards are available, the quiz is
    // started automatically because there is no usable count option. Once
    // that session finishes, returning to `count` would trigger the same
    // auto-start effect again and reopen the result flow forever. Leave the
    // station instead; the parent can show the normal mode selection again.
    if (wasAutoStartedWithoutCount) {
      if (onBackToMode) {
        onBackToMode();
      } else {
        setPhase("language");
      }
      return;
    }

    setIsPreparingQuizPool(true);
    setPhase("count");
  }

  async function prepareChestReward(tier: ChestTierDefinition["tier"]): Promise<ChestRewardOutcome | null> {
    if (quizFlowTest) {
      return createChestRewardPreview(tier);
    }

    if (!user || !quizSessionId) return null;
    setPendingChestAward(true);
    try {
      const result = await awardChestPoints(tier, quizSessionId);
      if (!result.success) return null;

      updateProfileField({
        chestPoints: result.awarded === false
          ? user.profile.chestPoints ?? 0
          : (user.profile.chestPoints ?? 0) + (result.points ?? 0),
        blueGems: result.balances?.blue,
        greenGems: result.balances?.green,
        purpleGems: result.balances?.purple,
      });
      await refreshStats();
      refreshLeaderboardPositions();
      return result.gemRewards?.length
        ? { points: result.points ?? getChestRewardPoints(tier), rewards: result.gemRewards, balances: result.balances }
        : null;
    } finally {
      setPendingChestAward(false);
    }
  }

  useEffect(() => {
    if (
      phase !== "result-pending" ||
      pendingAnswerWrites > 0 ||
      pendingChestAward
    ) {
      return;
    }

    let completed = false;
    let frameId: number | null = null;
    let fallbackTimerId: number | null = null;
    const resolvePendingResult = () => {
      if (completed) return;
      completed = true;
      if (fallbackTimerId !== null) {
        window.clearTimeout(fallbackTimerId);
        fallbackTimerId = null;
      }

      if (pendingRankUp) {
        if (!quizFlowTest) {
          announceQuizRankUp(pendingRankUp);
        }
        setRankUpReturn("result");
        setPhase("rank-up");
        return;
      }

      const startRank = quizStartRankRef.current;
      const didRankUp = startRank !== null && stats.rank.minPoints > startRank.minPoints;

      if (didRankUp) {
        if (!quizFlowTest) {
          announceQuizRankUp(stats.rank);
        }
        setPendingRankUpFromRank(startRank);
        setPendingRankUp(stats.rank);
        setRankUpReturn("result");
        setPhase("rank-up");
        return;
      }

      setPhase("result");
    };

    // A few embedded browsers can suppress animation-frame callbacks during
    // visibility changes. Keep result reconciliation moving even if that
    // happens; the visible pending result screen is already mounted meanwhile.
    fallbackTimerId = window.setTimeout(resolvePendingResult, 120);
    frameId = window.requestAnimationFrame(resolvePendingResult);

    return () => {
      completed = true;
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      if (fallbackTimerId !== null) window.clearTimeout(fallbackTimerId);
    };
  }, [
    pendingAnswerWrites,
    pendingChestAward,
    phase,
    pendingRankUp,
    announceQuizRankUp,
    quizFlowTest,
    stats.rank,
    stats.totalPoints,
    user?.id,
  ]);

  if ((!hydrated || cloudLoading || !cloudInventoryReady) && !canRenderPersistedQuizSetup) {
    return (
      <EmptyState
        title={formatSuperWaterText(locale, t("quiz.loadingTitle"))}
        titleClassName={canUseSuperWater(locale) ? "font-super-water" : undefined}
        description={formatSuperWaterText(locale, t("quiz.loadingDescription"))}
        descriptionClassName={canUseSuperWater(locale) ? "font-super-water" : undefined}
      />
    );
  }

  if (
    learnedReviewNotDue
  ) {
    const reviewDate = nextLearnedReviewAt === null
      ? null
      : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" })
        .format(new Date(nextLearnedReviewAt));

    return (
      <div className="flex w-full flex-1 items-center justify-center px-5 py-8">
        <section className="w-full max-w-md rounded-xl border border-white/10 bg-[#202020] px-6 py-7 text-center text-white">
          <h1 className="text-xl font-bold">{t("quiz.learnedReviewNotDueTitle")}</h1>
          <p className="mt-3 text-sm leading-6 text-white/75">
            {reviewDate
              ? t("quiz.learnedReviewNotDueDescription", { date: reviewDate })
              : t("quiz.noLearnedDescription")}
          </p>
          <Button
            className="mt-6 min-h-11 w-full rounded-lg bg-action-learned font-bold text-white hover:bg-action-review-hover"
            onClick={() => {
              if (phase === "count" && practiceLanguageStats.length > 0) {
                setPhase("language");
                return;
              }
              if (onBackToMode) {
                onBackToMode();
                return;
              }
              navigateWithRouteTransition(() => router.replace("/"));
            }}
          >
            {phase === "count" && practiceLanguageStats.length > 0
              ? t("quiz.changeReviewLanguage")
              : t("quiz.returnToLearningMode")}
          </Button>
        </section>
      </div>
    );
  }

  if (
    languageStats.length === 0 &&
    (phase === "language" || phase === "count")
  ) {
    return (
      <EmptyState
        className="max-lg:hidden"
        title={t(
          mode === "active"
            ? "inventory.emptyAnyTitle"
            : "inventory.emptyAnyLearnedTitle",
        )}
        description={t(
          mode === "active"
            ? "inventory.emptyAnyDescription"
            : "quiz.noLearnedDescription",
        )}
        action={
          <Button onClick={() => {
            navigateWithRouteTransition(() => router.push("/card-draw"));
          }}>
            {t("quiz.backToDraw")}
          </Button>
        }
      />
    );
  }

  const useCssQuizTransition =
    !supportsViewTransition || useCssQuizTransitionRef.current;

  if (phase === "language") {
    return (
      <div className="flex w-full flex-1 flex-col items-center justify-center">
        <LanguageSelection
          mode={mode}
          languageStats={practiceLanguageStats}
          hiddenLanguageCode={hiddenLocalePracticeLanguage?.code ?? null}
          selectedLanguage={selectedLanguage}
          locked={interactionLocked}
          onSelect={handleSelectLanguage}
          onBack={onBackToMode}
        />
      </div>
    );
  }

  if (phase === "quiz-type" && selectedLanguage) {
    return (
      <QuizPresentationSelection
        preparing={isPreparingQuizPool}
        onSelect={handleSelectQuizPresentation}
      />
    );
  }

  if (phase === "count" && selectedLanguage) {
    return (
      <div className="flex flex-1 flex-col items-stretch">
          <QuizCountSelection
            mode={mode}
            availableCount={availableCards.length}
            locked={interactionLocked}
            preparing={isPreparingQuizPool}
            enterWithCss={countSelectionEnterFromRight && useCssQuizTransition}
            onSelect={handleStartCount}
          />
      </div>
    );
  }

  if (!hydrated) {
    return (
      <EmptyState
        title={formatSuperWaterText(locale, t("quiz.loadingTitle"))}
        titleClassName={canUseSuperWater(locale) ? "font-super-water" : undefined}
        description={formatSuperWaterText(locale, t("quiz.loadingDescription"))}
        descriptionClassName={canUseSuperWater(locale) ? "font-super-water" : undefined}
      />
    );
  }

  if (phase === "word-repetition-intro" && wordRepetitionCards.length > 0) {
    return (
      <QuizWordRepetitionIntroView
        enterWithCss={useCssQuizTransition}
        onComplete={handleWordRepetitionIntroComplete}
      />
    );
  }

  if (phase === "word-repetition" && wordRepetitionCards[wordRepetitionIndex]) {
    return (
      <QuizWordRepetitionView
        key={wordRepetitionCards[wordRepetitionIndex].id}
        card={wordRepetitionCards[wordRepetitionIndex]}
        index={wordRepetitionIndex}
        total={wordRepetitionCards.length}
        enterWithCss={useCssQuizTransition}
        onComplete={handleWordRepetitionComplete}
        onExit={handleExit}
      />
    );
  }

  if (phase === "quiz-completion") {
    return (
      <QuizCompletionProgressView
        enterWithCss={useCssQuizTransition}
        finishedLabel={quizPresentationMode === "easy" ? t("quiz.practiceFinished") : undefined}
        onComplete={handleQuizCompletionComplete}
      />
    );
  }

  if (phase === "celebration" && lastLearned) {
    return (
      <CelebrationView
        key={`${easyLearningCelebrationIndex}:${lastLearned.id}`}
        card={lastLearned}
        basePoints={celebrationBasePoints ?? stats.totalPoints}
        enterWithCss={useCssQuizTransition}
        onContinue={handleContinueFromCelebration}
      />
    );
  }

  if (phase === "easy-learning-quiz" && easyLearningQuestion && selectedLanguage) {
    return (
      <>
        <div
          className="flex min-h-full w-full flex-1 items-center justify-center overflow-y-auto py-3"
          data-easy-learning-quiz-stage
          data-learn-quiz-page="easy-learning"
        >
          <EasyLearningMatchingView
            question={easyLearningQuestion}
            language={selectedLanguage}
            enterWithCss={useCssQuizTransition}
            onComplete={handleEasyLearningComplete}
          />
        </div>
        <UpgradeDialog
          open={limitError !== null}
          errorCode={limitError}
          onOpenChange={(open) => {
            if (!open) {
              setLimitError(null);
              const resume = easyLearningAfterLimitCloseRef.current;
              easyLearningAfterLimitCloseRef.current = null;
              if (resume) window.setTimeout(resume, 0);
            }
          }}
          selectedLanguage={selectedLanguage}
        />
      </>
    );
  }

  if (phase === "result" || phase === "result-pending") {
    const resultIsPending = phase === "result-pending";
    const achievementCards = getQuizAchievementCards(results);
    const earnedPoints = getQuizSessionEarnedPoints({
      currentTotalPoints: stats.totalPoints,
      startingTotalPoints: quizBasePointsRef.current,
      confirmedBonusPoints: bonusPointsAwarded,
      currentQuizResultPoints: user?.profile.quizResultPoints ?? quizResultPointsBaseRef.current,
      startingQuizResultPoints: quizResultPointsBaseRef.current,
    });
    const quizFlowTestCards = quizFlowTestCardsState;
    const quizFlowTestResults: QuizResult = {
      correct: quizFlowTestCards.slice(0, 10),
      incorrect: [],
      learned: quizFlowTestCards.slice(0, 3),
      // Include bonus-question answers so the test can show 80% accuracy
      // while the regular-card correct count remains exactly ten.
      bonusCorrect: 2,
      bonusIncorrect: 3,
    };
    const resultAchievementCards = quizFlowTest
      ? {
          learnedCards: quizFlowTestCards.slice(0, 10),
          advancedCards: quizFlowTestCards.slice(10, 20),
        }
      : achievementCards;
    const currentNormalItems = deck.filter((item) => !isBonusQuizItem(item));
    const nearLearnedCards = new Set(
      currentNormalItems
        .filter((item) => {
          if (mode !== "active" || item.willLearn || item.inventoryCard.status === "learned") {
            return false;
          }

          const requirement = getTierRequirement(item.card.tier);
          return item.inventoryCard.correctCount + 1 >= Math.max(1, requirement - 1);
        })
        .map((item) => item.card.id),
    ).size;
    const remainingActiveCards = selectedLanguage
      ? countInventoryCards({
          cards,
          language: selectedLanguage,
          status: "active",
        })
      : 0;
    const advancedCardProgress = Object.fromEntries(
      resultAchievementCards.advancedCards.map((card) => {
        const quizItem = deck.find((item) => item.card.id === card.id && item.isBonus !== true);
        const requirement = getTierRequirement(card.tier);
        const progressAfterAnswer = (quizItem?.inventoryCard.correctCount ?? 0) + 1;
        return [card.id, Math.min(requirement - 1, progressAfterAnswer)];
      }),
    );

    return (
      <QuizViewportOverlay
        learnPagePhase="result"
        overlay="result"
        className="fixed inset-x-0 top-0 z-30 flex items-center justify-center bg-background p-4 max-lg:bottom-0 max-lg:top-0 max-lg:p-0 lg:bottom-0 lg:top-16"
      >
        <div className="flex h-full w-full max-w-3xl items-center justify-center">
          <ResultFlowView
            mode={mode}
            presentationMode={quizPresentationMode}
            selectedLanguage={selectedLanguage}
            deckAdditionCandidateCards={deckAdditionCandidateCards}
            results={quizFlowTest ? quizFlowTestResults : results}
            earnedPoints={earnedPoints}
            selectedCount={quizFlowTest ? 10 : selectedCount}
            ownedCardCount={cards.length}
            quizSessionId={quizSessionId}
            quizDurationSeconds={quizFlowTest ? 60 : quizDurationSeconds ?? 0}
            chestOpened={chestOpened}
            showChestRewardGate
            chestTier={awardedChestTier}
            chestTotalPoints={stats.totalPoints}
            currentTotalPoints={stats.totalPoints}
            quizFlowTest={quizFlowTest}
            performanceRewardTest={quizFlowTest}
            leaderboardPayload={quizLeaderboardData}
            leaderboardLoading={quizLeaderboardLoading}
            leaderboardRefreshing={quizLeaderboardRefreshing}
            leaderboardPositionBeforeQuiz={quizStartLeaderboardPositionRef.current}
            leaderboardPointsBeforeQuiz={quizBasePointsRef.current}
            onRewardError={handlePerformanceRewardError}
            onRewardPersisted={handlePerformanceRewardPersisted}
            onRewardRankUp={announceQuizRankUp}
            onChestRewardReady={awardedChestTier
              ? () => prepareChestReward(awardedChestTier.tier)
              : undefined}
            onContinue={handleResultChestFlowComplete}
            streakRewardStreak={getRewardableQuizStreak(maxStreak)}
            streakRewardPoints={getQuizStreakRewardPoints(maxStreak)}
            locked={resultIsPending}
            showResultMessage={resultMessageOnResult}
            learnedCards={resultAchievementCards.learnedCards}
            advancedCards={resultAchievementCards.advancedCards}
            advancedCardProgress={advancedCardProgress}
            remainingActiveCards={remainingActiveCards}
            nearLearnedCards={nearLearnedCards}
            nearLevelUpCards={resultAchievementCards.advancedCards.length}
            rankProgressPercent={stats.rankProgressPercent}
            pointsToNextRank={stats.pointsToNextRank}
            currentRankIcon={stats.rank.icon}
            nextRankIcon={stats.nextRank?.icon ?? null}
            gainedGems={0}
            onResultInventoryRefresh={refreshResultInventorySnapshot}
            onResultMessageComplete={() => setResultMessageOnResult(false)}
            onRestart={handleRestart}
            onRestartToModeSelection={() => handleRestart("quiz-type")}
            onExit={handleExit}
          />
        </div>
      </QuizViewportOverlay>
    );
  }

  if (phase === "rank-up" && pendingRankUp) {
    return (
      <RankUpMenu
        rank={pendingRankUp}
        fromRank={pendingRankUpFromRank ?? undefined}
        enableQuizEndTripleTapContinue
        firmCloseVibration
        onClose={() => {
          const completedRank = pendingRankUp;
          const returnTo = rankUpReturn;

          setPendingRankUp(null);
          setPendingRankUpFromRank(null);
          setRankUpReturn(null);

          if (completedRank) {
            // The next rank check must start from the rank the user just saw.
            // This also allows a later question to present another rank-up in
            // the same quiz without replaying the same one.
            quizStartRankRef.current = completedRank;
            rankCheckNeededRef.current = false;
          }

          if (returnTo === "quiz") {
            setLastLearned(null);
            setCelebrationBasePoints(null);
            advanceQuizRef.current({
              bypassCelebration: true,
              skipRankUpCheck: true,
            });
            return;
          }

          setPhase("result");
        }}
      />
    );
  }

  if (phase === "streak-celebration") {
    return (
      <QuizStreakCelebrationView
        streak={streak}
        enterWithCss={useCssQuizTransition}
        onComplete={() => advanceQuizRef.current()}
      />
    );
  }

  if (phase === "streak-reward") {
    const testGemRewards: GemRewards = [
      { type: "blue", amount: 1 },
      { type: "green", amount: 1 },
      { type: "purple", amount: 1 },
    ];
    return (
      <QuizStreakCelebrationView
        streak={getRewardableQuizStreak(maxStreak)}
        enterWithCss={useCssQuizTransition}
        onPress={handleStreakRewardPress}
        rewardPoints={getQuizStreakRewardPoints(maxStreak)}
        totalPoints={stats.totalPoints}
        gemRewards={quizFlowTest ? testGemRewards : streakGemRewards}
        gemBalances={quizFlowTest ? { blue: 51, green: 31, purple: 16 } : streakGemBalances}
        onComplete={handleStreakRewardComplete}
      />
    );
  }

  if (phase === "chest-celebration") {
    const achievementCards = getQuizAchievementCards(results);
    const advancedCardProgress = Object.fromEntries(
      achievementCards.advancedCards.map((card) => {
        const quizItem = deck.find((item) => item.card.id === card.id && item.isBonus !== true);
        const requirement = getTierRequirement(card.tier);
        const progressAfterAnswer = (quizItem?.inventoryCard.correctCount ?? 0) + 1;
        return [card.id, Math.min(requirement - 1, progressAfterAnswer)];
      }),
    );

      return (
        <QuizViewportOverlay
          overlay="result"
          learnPagePhase="result"
          className="animate-screen-pop fixed inset-0 z-[100] flex items-center justify-center bg-background p-0"
        >
          <ChestCelebrationView
            learnedCards={achievementCards.learnedCards}
            advancedCards={achievementCards.advancedCards}
            advancedCardProgress={advancedCardProgress}
            onComplete={() => {
              const nextPhase = chestCelebrationNextPhase ?? "chest";
              setChestCelebrationNextPhase(null);
              setPhase(nextPhase);
            }}
          />
        </QuizViewportOverlay>
      );
  }

  if (chestRewardsEnabled && phase === "chest" && selectedCount) {
    const tier = awardedChestTier ?? getChestTierByCount(selectedCount);

    if (tier) {
      return (
        <QuizViewportOverlay
          overlay="chest"
          className="animate-screen-pop fixed inset-0 z-40 flex items-center justify-center bg-background p-0 sm:p-6"
        >
          <ChestOpeningView
            tier={tier}
            totalPoints={stats.totalPoints}
            onComplete={handleChestComplete}
            onRewardReady={() => prepareChestReward(tier.tier)}
          />
        </QuizViewportOverlay>
      );
    }
  }

  const isQuizPhase = phase === "quiz";

  if (!isQuizPhase) {
    return null;
  }

  const item = deck[currentIndex];

  if (!item) {
    return (
      <EmptyState
        title={t(
          mode === "active" ? "quiz.noActiveTitle" : "quiz.noLearnedTitle",
        )}
        description={t(
          mode === "active"
            ? "quiz.noActiveDescription"
            : "quiz.noLearnedDescription",
        )}
        action={
          <Link href="/card-draw" className={buttonClassName("primary", "md")}>
            {t("quiz.backToDraw")}
          </Link>
        }
      />
    );
  }

  const learnedCardLimit = PLAN_LIMITS[effectivePlan].learnedCards;
  const learnedCardCount = cards.filter((card) => card.status === "learned").length;
  const isLearnedCardLimit =
    effectivePlan === "free" &&
    item.willLearn &&
    typeof learnedCardLimit === "number" &&
    learnedCardCount >= learnedCardLimit;

  const practiceCardKey = `${currentIndex}:${item.card.id}`;
  const isPracticeCardRevealed = revealedPracticeCardKey === practiceCardKey;
  const regularProgress = getRegularQuizProgress(
    deck,
    currentIndex,
    activeQuizPoolSessionRef.current?.targetRegularCount,
  );
  const mobileQuestionPrompt = isBonusQuizItem(item)
    ? getBonusCopy(locale).intro
    : item.questionType === "listening"
      ? t("quiz.listeningPrompt")
      : item.questionType === "definition"
        ? t("quiz.wordLearningQuestion")
        : item.questionType === "sentence-completion"
          ? t("quiz.sentenceCompletionPrompt")
          : item.questionType === "group"
            ? t("quiz.groupMeaningPrompt")
          : item.questionType === "true-false"
            ? t("games.wordChallenge.question")
            : item.questionType === "text"
              ? t("quiz.wordLearningQuestion")
              : t("quiz.recallPrompt");
  const isCardFirstQuestion =
    !isBonusQuizItem(item) &&
    (item.questionType === "choice" ||
      item.questionType === "listening" ||
      item.questionType === "definition" ||
      item.questionType === "true-false" ||
      item.questionType === "group");
  const rerollAction: QuizRerollAction | undefined = !isBonusQuizItem(item)
    ? {
        onReroll: () => void handleRerollQuestion(),
        disabled:
          !user ||
          rerollingQuestion ||
          showingAnswer ||
          isAiValidating ||
          (user.profile.greenGems ?? 0) < GEM_COSTS.rerollQuestion.amount,
        loading: rerollingQuestion,
      }
    : undefined;
  const textMascotAnimation =
    item.questionType === "text"
      ? getNextTextMascotAnimation(`${currentIndex}:${item.card.id}`)
      : undefined;

  return (
    <>
      {bonusRewardHudExitVisible ? (
        <BonusRewardHud
          totalPoints={Math.max(stats.totalPoints, quizBasePointsRef.current + bonusPointsDisplayed)}
          scorePulse={bonusScorePulse}
          gemBalances={bonusGemDisplayBalances}
          gemPulse={bonusGemPulse}
          exiting
        />
      ) : null}
      {isWaitingForQuizPool && !isLearnedCardLimit ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[500] flex items-center justify-center gap-3 bg-background/75 text-foreground backdrop-blur-sm"
        >
          <Loader2 className="size-7 animate-spin" aria-hidden="true" />
          <span>{t("quiz.loadingTitle")}</span>
        </div>
      ) : null}
      <MobileQuizTopBar
        currentIndex={regularProgress.current - 1}
        total={regularProgress.total}
        questionPrompt={isLearnedCardLimit || quizPresentationMode === "easy" ? null : mobileQuestionPrompt}
        practiceItem={
          !isLearnedCardLimit && quizPresentationMode === "easy" && !isBonusQuizItem(item)
            ? item
            : undefined
        }
        practiceItemRevealed={!isLearnedCardLimit && isPracticeCardRevealed}
        questionPromptAccent={!isLearnedCardLimit && quizPresentationMode === "classic" && (item.questionType === "definition" || item.questionType === "text")}
        questionPromptIsBonus={!isLearnedCardLimit && quizPresentationMode === "classic" && isBonusQuizItem(item)}
        onExit={handleExit}
        entryAnimated={false}
      />
      <div
        className="quiz-transition-viewport relative mx-auto flex h-auto w-full max-w-5xl flex-col justify-center overflow-x-hidden overflow-y-hidden bg-transparent max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[calc(5rem+15px+env(safe-area-inset-bottom))] max-lg:top-[var(--app-header-height)] max-lg:max-w-none max-lg:justify-start max-lg:overflow-hidden max-lg:overscroll-none lg:h-full"
        data-learn-quiz-page="quiz"
        style={{
          "--quiz-correct-animation-duration": `${correctAnswerAnimationDurationMs}ms`,
        } as CSSProperties}
      >
        <MobileQuizFeedback
          isOpen={
            !isLearnedCardLimit &&
            quizPresentationMode === "classic" &&
            showingAnswer &&
            lastAnswerCorrect !== null &&
            !lastAnswerCorrect
          }
          isCorrect={lastAnswerCorrect ?? false}
          correctAnswer={
            item.questionType === "group"
              ? item.question.options.find(
                  (option) => option.card.id === item.question.correctOptionId,
                )?.card.term
              : getFeedbackCorrectAnswer(item)
          }
          onNext={handleNext}
          showNextButton={!pendingStreak && !bonusFlightActive}
        />
        <div
          key={`quiz-flow-${currentIndex}-${isBonusQuizItem(item) ? item.bonusId : item.card.id}`}
          className={cn(
            useCssQuizTransition && "quiz-flow-enter-right",
            "relative z-[100] isolate flex min-h-0 w-full",
            isLearnedCardLimit
              ? "h-full flex-1 flex-col overflow-hidden px-4 py-2"
              : "min-h-full flex-col items-center justify-center gap-3 px-4 py-4 lg:grid lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-6 lg:px-0 lg:py-0",
            mobileQuestionPrompt && !isLearnedCardLimit && "max-lg:pt-[3.5rem]",
          )}
          style={{ zIndex: 100 }}
          data-quiz-mobile-layout={
            isLearnedCardLimit
              ? "learned-card-limit"
              : quizPresentationMode === "easy"
                ? "easy-practice"
                : item.questionType
          }
        >
          {isLearnedCardLimit ? (
            <LearnedCardLimitQuizView
              key={item.card.id}
              card={item.card}
              inventoryCard={item.inventoryCard}
              onSkip={() => advanceQuiz({ bypassCelebration: true, lastLearnedOverride: null })}
              onPurchaseSuccess={refreshEntitlementsAfterLearnedCardLimitPurchase}
            />
          ) : null}
          {!isLearnedCardLimit && (
          <div
            className={cn(
              "relative z-50 isolate flex w-full max-w-md flex-col justify-center gap-3 lg:order-1 lg:col-start-1 lg:row-start-1 lg:max-w-none lg:gap-4",
              isBonusQuizItem(item)
                ? "order-1 max-lg:min-h-0 max-lg:flex-1 max-lg:pb-0"
                : cn(isCardFirstQuestion ? "order-3" : "order-1", "max-lg:pb-3"),
            )}
            style={{ zIndex: 50 }}
            data-quiz-mobile-question
          >
            {quizPresentationMode === "easy" ? (
              isBonusQuizItem(item) ? null : (
                <QuizPracticeSwipeCard
                  key={`${currentIndex}:${item.card.id}`}
                  item={item}
                  disabled={showingAnswer}
                  onReveal={() => setRevealedPracticeCardKey(practiceCardKey)}
                  onSwipe={handlePracticeSwipe}
                />
              )
            ) : (
              <>
                <QuizCounter currentIndex={regularProgress.current - 1} total={regularProgress.total} />
                <QuizProgressHeader mode={mode} item={item} />
                <div className="flex flex-1 flex-col justify-center">
              {isBonusQuizItem(item) ? (
                <BonusQuestionView
                  key={currentIndex}
                  question={item.bonusQuestion}
                   language={item.card.language}
                   showingAnswer={showingAnswer}
                   answerAccepted={lastAnswerCorrect}
                   wasSkipped={isBonusQuizItem(item) && lastAnswer === ""}
                   canAdvance={!pendingStreak && !bonusFlightActive}
                  rewardReady={bonusRewardReady}
                  showPointFlight={bonusPointFlightEnabled}
                  totalPoints={Math.max(stats.totalPoints, quizBasePointsRef.current + bonusPointsDisplayed)}
                  scorePulse={bonusScorePulse}
                  gemBalances={bonusGemDisplayBalances}
                  gemPulse={bonusGemPulse}
                  gemRewards={bonusGemRewards}
                  onSubmit={handleBonusAnswer}
                  onSkip={handleSkip}
                  onNext={handleNext}
                  onFlightStart={() => {
                    bonusFlightBaseRef.current = bonusPointsDisplayed;
                  }}
                  onPointArrive={(points) => {
                    setBonusPointsDisplayed((current) =>
                      Math.max(current, bonusFlightBaseRef.current + points),
                    );
                    setBonusScorePulse((current) => current + 1);
                  }}
                  onFlightComplete={() => {
                    bonusPointFlightDoneRef.current = true;
                    finishBonusRewardFlow();
                  }}
                  onGemArrive={handleBonusGemArrive}
                  onGemFlightComplete={() => {
                    bonusGemFlightDoneRef.current = true;
                    finishBonusGemDisplay(bonusGemFinalBalancesRef.current);
                    finishBonusRewardFlow();
                  }}
                  rewardRevealVisible={bonusRewardRevealVisible}
                  onRewardCollect={handleBonusRewardCollect}
                />
              ) : item.questionType === "choice" ? (
                <ChoiceQuestion
                  key={currentIndex}
                  item={item}
                  showingAnswer={showingAnswer}
                  selectedAnswer={lastAnswer}
                  promptClassName="max-lg:hidden"
                  onAnswer={handleAnswer}
                  correctAnswerPlaybackRate={getCorrectAnswerPlaybackRate(streak + 1)}
                  onSkip={handleSkip}
                  rerollAction={rerollAction}
                  onNext={handleNext}
                  showNextButton={false}
                />
              ) : item.questionType === "group" ? (
                <GroupQuestion
                  key={currentIndex}
                  item={item}
                  showingAnswer={showingAnswer}
                  selectedAnswer={lastAnswer}
                  onAnswer={handleAnswer}
                  correctAnswerPlaybackRate={getCorrectAnswerPlaybackRate(streak + 1)}
                  onSkip={handleSkip}
                  rerollAction={rerollAction}
                  onNext={handleNext}
                  showNextButton={false}
                />
              ) : item.questionType === "listening" ? (
                <ListeningQuestion
                  key={currentIndex}
                  item={item}
                  showingAnswer={showingAnswer}
                  selectedAnswer={lastAnswer}
                  onAnswer={handleAnswer}
                  correctAnswerPlaybackRate={getCorrectAnswerPlaybackRate(streak + 1)}
                  onSkip={handleSkip}
                  rerollAction={rerollAction}
                  onNext={handleNext}
                  showNextButton={false}
                />
              ) : item.questionType === "definition" ? (
                <DefinitionQuestion
                  key={currentIndex}
                  item={item}
                  showingAnswer={showingAnswer}
                  selectedAnswer={lastAnswer}
                  onAnswer={handleAnswer}
                  correctAnswerPlaybackRate={getCorrectAnswerPlaybackRate(streak + 1)}
                  onSkip={handleSkip}
                  rerollAction={rerollAction}
                  onNext={handleNext}
                  showNextButton={false}
                  isFirstQuestion={currentIndex === 0}
                />
              ) : item.questionType === "true-false" ? (
                <TrueFalseQuestion
                  key={currentIndex}
                  item={item}
                  showingAnswer={showingAnswer}
                  selectedAnswer={lastAnswer}
                  promptClassName="max-lg:hidden"
                  onAnswer={handleAnswer}
                  correctAnswerPlaybackRate={getCorrectAnswerPlaybackRate(streak + 1)}
                  onSkip={handleSkip}
                  rerollAction={rerollAction}
                  onNext={handleNext}
                  showNextButton={false}
                />
              ) : item.questionType === "sentence-completion" ? (
                <SentenceCompletionQuestion
                  key={currentIndex}
                  item={item}
                  showingAnswer={showingAnswer}
                  isAiValidating={isAiValidating}
                  aiValidatingAnswer={aiValidatingSentenceAnswer}
                  selectedAnswer={lastAnswer}
                  answerAccepted={lastAnswerCorrect}
                  onAnswer={handleSentenceCompletionAnswer}
                  onSkip={handleSkip}
                  rerollAction={rerollAction}
                  onNext={handleNext}
                  showNextButton={false}
                />
              ) : (
                <TextQuestion
                  key={currentIndex}
                  item={item}
                  textAnswer={textAnswer}
                  textResult={textResult}
                  showingAnswer={showingAnswer}
                  isAiValidating={isAiValidating}
                  onChange={setTextAnswer}
                  onSubmitText={handleTextSubmit}
                  onSkip={handleSkip}
                  rerollAction={rerollAction}
                  onNext={handleNext}
                  mascotAnimation={textMascotAnimation}
                   showNextButton={false}
                  isFirstQuestion={currentIndex === 0}
                />
              )}
            </div>
              </>
            )}
          </div>
          )}
        </div>

        <div
          className="pointer-events-none absolute inset-0 z-[110]"
          style={{ zIndex: 110 }}
          data-quiz-transition-action-host
        />
      </div>

      {cardProgressFeedback ? (
        <CardProgressReveal
          item={item}
          feedback={cardProgressFeedback}
          enterWithCss={useCssQuizTransition}
          onContinue={completeCardProgressReveal}
        />
      ) : null}

      <UpgradeDialog
        open={limitError !== null}
        errorCode={limitError}
        onOpenChange={(open) => {
          if (!open) {
            setLimitError(null);
          }
        }}
        selectedLanguage={selectedLanguage ?? undefined}
      />
    </>
  );
}

export function CardProgressReveal({
  item,
  feedback,
  enterWithCss,
  onContinue,
}: {
  item: QuizCardProgressRevealItem;
  feedback: QuizCardProgressFeedback;
  enterWithCss: boolean;
  onContinue: () => void;
}) {
  const t = useT();
  const [hasStarted, setHasStarted] = useState(false);
  const [progressColorSettled, setProgressColorSettled] = useState(false);
  const progressTimerRef = useRef<number | null>(null);
  const progressCloseTimerRef = useRef<number | null>(null);
  const continueScheduledRef = useRef(false);
  const progressCount = hasStarted ? feedback.targetCount : feedback.baseCount;

  useEffect(() => {
    return () => {
      if (progressTimerRef.current !== null) window.clearTimeout(progressTimerRef.current);
      if (progressCloseTimerRef.current !== null) {
        window.clearTimeout(progressCloseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const idleVibrationTimer = window.setTimeout(() => vibrate("tap"), 720);
    return () => window.clearTimeout(idleVibrationTimer);
  }, []);

  function completeReveal() {
    if (continueScheduledRef.current) return;
    continueScheduledRef.current = true;
    if (progressTimerRef.current !== null) {
      window.clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (progressCloseTimerRef.current !== null) {
      window.clearTimeout(progressCloseTimerRef.current);
      progressCloseTimerRef.current = null;
    }
    onContinue();
  }

  function handleContinue() {
    if (hasStarted) {
      // A second tap remains an intentional skip. The completion guard makes
      // it race-safe with animationend and the fallback timer.
      vibrate("firm-tap");
      completeReveal();
      return;
    }

    setHasStarted(true);
    vibrate("result");
    playSoundEffect("points");

    progressTimerRef.current = window.setTimeout(() => {
      progressTimerRef.current = null;
      setProgressColorSettled(true);
      progressCloseTimerRef.current = window.setTimeout(
        completeReveal,
        QUIZ_CARD_LEVEL_UP_SHRINK_DURATION_MS + QUIZ_CARD_LEVEL_UP_ANIMATION_FALLBACK_BUFFER_MS,
      );
    }, QUIZ_CARD_PROGRESS_ADVANCE_DURATION_MS);
  }

  return (
    <div
      className={cn(
        "absolute inset-0 z-[80] flex cursor-pointer items-center justify-center overflow-y-auto bg-background px-5 py-8 text-center",
        hasStarted && "animate-quiz-tier-background-flash",
      )}
      style={{ "--quiz-tier-flash-color": TIER_RAY_COLOR_VARIABLES[item.card.tier] } as CSSProperties}
      role="button"
      tabIndex={0}
      aria-label={t("quiz.tapToContinue")}
      data-no-tap-vibrate
      onClick={handleContinue}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          handleContinue();
        }
      }}
      data-quiz-card-progress-started={hasStarted ? "true" : undefined}
      data-quiz-card-progress-reveal
    >
      <div className={cn(
        enterWithCss && "quiz-flow-enter-right",
        "relative z-10 flex min-h-full w-full max-w-md flex-col items-center justify-center gap-4",
      )}>
        <div
          className={cn(
            "relative my-2 aspect-[3/4] w-[min(58vw,15rem)] max-w-full sm:my-4 sm:w-[min(30vw,17rem)]",
            !hasStarted && "animate-quiz-card-idle-attention",
          )}
          style={
            !hasStarted
              ? { animationDuration: `${QUIZ_CARD_PROGRESS_IDLE_ROTATION_DURATION_MS}ms` }
              : undefined
          }
        >
          <div
            className={cn(
              "relative z-10 h-full w-full",
              hasStarted && !progressColorSettled && "animate-quiz-card-level-up-grow-hold",
              progressColorSettled && "animate-quiz-card-level-up-shrink",
            )}
            onAnimationEnd={(event) => {
              if (event.animationName === "quiz-card-level-up-shrink") {
                completeReveal();
              }
            }}
          >
            <VocabularyCardView
              card={item.card}
              inventory={item.inventoryCard}
              owned
              initialFace="front"
              face="front"
              flippable={false}
              showActions={false}
              footerProgressCount={progressCount}
              progressAnimationActive={hasStarted && !progressColorSettled}
              className="h-full w-full min-h-0 max-w-full max-sm:min-h-0"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function MobileQuizCard({
  item,
  compact = false,
  progressAnimation = false,
  face,
  feedbackStage,
  footerProgressCount,
}: {
  item: QuizItem;
  compact?: boolean;
  progressAnimation?: boolean;
  face: "front" | "back";
  feedbackStage: QuizCardFeedbackStage;
  footerProgressCount?: number;
}) {
  const slotRef = useRef<HTMLDivElement>(null);
  const centerFrameRef = useRef<number | null>(null);
  const returnTimeoutRef = useRef<number | null>(null);
  const [floatingFrame, setFloatingFrame] = useState<{
    origin: {
      left: number;
      top: number;
      width: number;
      height: number;
    };
    returnTarget?: {
      left: number;
      top: number;
      width: number;
      height: number;
    };
  } | null>(null);
  const [isCentered, setIsCentered] = useState(false);
  const [lockedTapCount, setLockedTapCount] = useState(0);
  const isMobileViewport = useSyncExternalStore(
    (callback) => {
      window.addEventListener("resize", callback);
      return () => window.removeEventListener("resize", callback);
    },
    () => window.innerWidth < 1024,
    () => false,
  );
  const isFeedbackActive = feedbackStage !== "idle";
  const isLockedBeforeAnswer = isMobileViewport && face === "back" && !isFeedbackActive;

  function handleLockedCardPress() {
    if (!isLockedBeforeAnswer) return;

    setLockedTapCount((current) => current + 1);
    vibrate("incorrect");
  }

  useLayoutEffect(() => {
    if (!slotRef.current) return;

    if (isFeedbackActive && !floatingFrame) {
      const rect = slotRef.current.getBoundingClientRect();
      setFloatingFrame({
        origin: {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        },
      });
      return;
    }

    // The quiz layout can move while feedback is visible. Read the slot again
    // after the footer disappears so the floating card returns to its real home.
    if (!isFeedbackActive && floatingFrame && !floatingFrame.returnTarget) {
      const rect = slotRef.current.getBoundingClientRect();
      setFloatingFrame((current) =>
        current
          ? {
              ...current,
              returnTarget: {
                left: rect.left,
                top: rect.top,
                width: rect.width,
                height: rect.height,
              },
            }
          : current,
      );
    }
  }, [floatingFrame, isFeedbackActive]);

  useEffect(() => {
    if (!floatingFrame) return;

    if (isFeedbackActive) {
      centerFrameRef.current = window.requestAnimationFrame(() => setIsCentered(true));
      return () => {
        if (centerFrameRef.current !== null) {
          window.cancelAnimationFrame(centerFrameRef.current);
          centerFrameRef.current = null;
        }
      };
    }

    if (!floatingFrame.returnTarget) return;

    centerFrameRef.current = window.requestAnimationFrame(() => setIsCentered(false));
    returnTimeoutRef.current = window.setTimeout(() => {
      setFloatingFrame(null);
      returnTimeoutRef.current = null;
    }, QUIZ_CARD_RETURN_SETTLE_DURATION_MS);

    return () => {
      if (centerFrameRef.current !== null) {
        window.cancelAnimationFrame(centerFrameRef.current);
        centerFrameRef.current = null;
      }
      if (returnTimeoutRef.current !== null) {
        window.clearTimeout(returnTimeoutRef.current);
        returnTimeoutRef.current = null;
      }
    };
  }, [floatingFrame, isFeedbackActive]);

  useEffect(() => () => {
    if (centerFrameRef.current !== null) {
      window.cancelAnimationFrame(centerFrameRef.current);
    }
    if (returnTimeoutRef.current !== null) {
      window.clearTimeout(returnTimeoutRef.current);
    }
  }, []);

  const returnOffset = floatingFrame?.returnTarget
    ? {
        x: floatingFrame.returnTarget.left - floatingFrame.origin.left,
        y: floatingFrame.returnTarget.top - floatingFrame.origin.top,
      }
    : { x: 0, y: 0 };
  const centerOffset = floatingFrame && typeof window !== "undefined"
    ? {
        x: window.innerWidth / 2 - (floatingFrame.origin.left + floatingFrame.origin.width / 2),
        y: window.innerHeight / 2 - (floatingFrame.origin.top + floatingFrame.origin.height / 2),
      }
    : null;
  const centeredCardScale = compact
    ? QUIZ_CARD_CENTER_SCALE / QUIZ_CARD_COMPACT_SCALE
    : QUIZ_CARD_CENTER_SCALE;
  const floatingStyle: CSSProperties | undefined = floatingFrame
    ? {
        left: floatingFrame.origin.left,
        top: floatingFrame.origin.top,
        width: floatingFrame.origin.width,
        height: floatingFrame.origin.height,
        transformOrigin: "center",
        transform: isCentered && centerOffset
          ? `translate3d(${centerOffset.x}px, ${centerOffset.y}px, 0) scale(${centeredCardScale})`
          : `translate3d(${returnOffset.x}px, ${returnOffset.y}px, 0) scale(1)`,
      }
    : undefined;
  const cardShellStyle: CSSProperties | undefined = floatingFrame
    ? {
      height: isCentered
        ? `calc(100% + ${QUIZ_CARD_PROGRESS_FOOTER_HEIGHT_PX}px)`
        : "100%",
      transform: isCentered
        ? `translateY(-${QUIZ_CARD_PROGRESS_FOOTER_HEIGHT_PX / 2}px)`
        : "translateY(0)",
      }
    : undefined;

  const cardFrame = (
    <div
      key={lockedTapCount}
      className={cn(
        "h-full w-full transform-gpu transition-transform duration-[480ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform",
        // Above the question UI, below every quiz-wide overlay (streak, rewards, results).
        floatingFrame ? "fixed z-20" : "relative",
        isLockedBeforeAnswer && lockedTapCount > 0 && "animate-quiz-card-locked-shake",
      )}
      data-quiz-card-feedback={feedbackStage}
      data-quiz-card-locked={isLockedBeforeAnswer ? "true" : "false"}
      data-quiz-card-locked-tap-count={lockedTapCount}
      aria-disabled={isLockedBeforeAnswer || undefined}
      onClick={isLockedBeforeAnswer ? handleLockedCardPress : undefined}
      style={floatingStyle}
    >
      <div
        className={cn(
          "h-full w-full",
          progressAnimation && floatingFrame !== null && isCentered && "animate-quiz-card-progress-void",
        )}
        data-quiz-card-progress-animation={
          progressAnimation && floatingFrame !== null && isCentered ? "true" : undefined
        }
      >
        <div
          className="h-full w-full transition-[height,transform] duration-[480ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={cardShellStyle}
        >
          <VocabularyCardView
            card={item.card}
            inventory={item.inventoryCard}
            owned
            initialFace="back"
            face={face}
            flippable={false}
            footerProgressCount={footerProgressCount}
            className="h-full w-full min-h-0 max-sm:min-h-0"
          />
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={slotRef}
      className={cn(
        "relative aspect-[3/4] w-[min(285px,calc((100vw-3rem)/2))] max-w-full shrink-0",
        compact && "origin-bottom scale-[0.78]",
      )}
      data-quiz-mobile-card
      data-quiz-mobile-card-kind={item.questionType}
      data-quiz-card-term={item.card.term}
      data-quiz-card-feedback={feedbackStage}
    >
      {floatingFrame ? createPortal(cardFrame, document.body) : cardFrame}
    </div>
  );
}

function shuffle<T>(items: T[]) {
  return [...items].sort(() => Math.random() - 0.5);
}

const BONUS_QUESTION_KINDS: readonly BonusQuestionKind[] = [
  "matching",
  "sentence-order",
  "category-sort",
  "imposter",
];

function getBonusKind(excludedKinds: ReadonlySet<BonusQuestionKind>): BonusQuestionKind {
  const availableKinds = BONUS_QUESTION_KINDS.filter(
    (kind) => kind === "matching" || !excludedKinds.has(kind),
  );
  const totalWeight = availableKinds.reduce(
    (total, kind) => total + BONUS_QUESTION_TYPE_WEIGHTS[kind],
    0,
  );
  let roll = Math.random() * totalWeight;

  for (const kind of availableKinds) {
    roll -= BONUS_QUESTION_TYPE_WEIGHTS[kind];
    if (roll < 0) return kind;
  }

  return "matching";
}

function buildFallbackBonusQuestion(
  kind: BonusQuestionKind,
  cards: VocabularyCard[],
  language: LanguageCode,
  locale: LocaleCode,
  seed: string,
  catalogCards: readonly VocabularyCard[],
  learnedCards: VocabularyCard[] = [],
): BonusQuestion | null {
  if (kind === "matching") {
    return buildMatchingBonusQuestion(cards, locale, seed, learnedCards);
  }

  if (kind === "sentence-order") {
    return buildFallbackSentenceOrderQuestion(cards, seed, catalogCards, locale);
  }

  if (kind === "category-sort") {
    return buildFallbackCategoryBonusQuestion(language, seed, catalogCards, cards);
  }

  return buildImposterBonusQuestion(language, seed, catalogCards, cards);
}

function isBonusQuizItem(item: QuizItem): item is BonusQuizItem {
  return item.isBonus === true;
}

function getFeedbackCorrectAnswer(item: QuizItem): string | undefined {
  if (isBonusQuizItem(item)) {
    const question = item.bonusQuestion;

    if (question.kind === "imposter") {
      return question.options.find((option) => option.id === question.correctOptionId)?.text;
    }

    if (question.kind === "sentence-order") {
      const tokenById = new Map(
        question.tokens.map((token) => [token.id, token.text]),
      );
      const acceptedOrder = question.acceptedTokenOrders[0] ?? [];
      const sentence = acceptedOrder
        .map((tokenId) => tokenById.get(tokenId))
        .filter((token): token is string => Boolean(token))
        .join(" ");

      return sentence || undefined;
    }

    return undefined;
  }

  switch (item.questionType) {
    case "choice":
    case "definition":
    case "listening":
    case "text":
    case "sentence-completion":
      return item.question.correctAnswer;
    case "group":
      return item.question.options.find(
        (option) => option.card.id === item.question.correctOptionId,
      )?.card.term;
    case "true-false":
      return item.question.actualMeaning;
    default:
      return undefined;
  }
}

function getRegularQuizProgress(
  deck: QuizItem[],
  currentIndex: number,
  expectedRegularCount?: number,
) {
  const regularItems = deck.filter((item) => !isBonusQuizItem(item));
  const currentRegularCount = deck
    .slice(0, currentIndex + 1)
    .filter((item) => !isBonusQuizItem(item)).length;

  return {
    current: Math.max(1, currentRegularCount),
    total: Math.max(1, expectedRegularCount ?? regularItems.length),
  };
}

function completeSentence(sentenceWithBlank: string, answer: string) {
  return sentenceWithBlank.replace("_____", answer);
}

function useSpeakQuizTermAfterEntry(
  card: Pick<VocabularyCard, "id" | "term" | "language">,
  voiceProfile?: ReturnType<typeof getCharacterVoiceProfile>,
) {
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      speakCardTerm(
        card.term,
        card.language,
        voiceProfile?.gender,
        voiceProfile?.age,
      );
    }, QUIZ_QUESTION_ENTRY_DURATION_MS);

    return () => window.clearTimeout(timeoutId);
  }, [card.id, card.language, card.term, voiceProfile?.age, voiceProfile?.gender]);
}

function useSpeakTextAfterEntry(text: string, language: LanguageCode) {
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      speakText(text, language);
    }, QUIZ_QUESTION_ENTRY_DURATION_MS);

    return () => window.clearTimeout(timeoutId);
  }, [language, text]);
}

export function LanguageSelection({
  mode,
  languageStats,
  hiddenLanguageCode,
  selectedLanguage,
  locked = false,
  onSelect,
  onBack,
}: {
  mode: PracticeMode;
  languageStats: Array<{
    code: LanguageCode;
    count: number;
    nativeName: string;
  }>;
  hiddenLanguageCode: LanguageCode | null;
  selectedLanguage: LanguageCode | null;
  locked?: boolean;
  onSelect: (language: LanguageCode) => void;
  onBack?: () => void;
}) {
  const { locale } = useLocale();
  const t = useT();
  const hiddenLanguageName = hiddenLanguageCode
    ? getLanguageDisplayName(hiddenLanguageCode, locale)
    : null;
  const modeColor = MODE_STYLE[mode].bg;

  return (
    <div
      data-quiz-language-selection
      className={cn(
        "animate-screen-pop mx-auto flex h-full min-h-0 w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-border bg-background p-5 text-foreground transition-colors duration-300 sm:p-8 lg:min-w-[56rem] lg:max-w-5xl lg:p-10 max-lg:max-w-none max-lg:rounded-none max-lg:border-x-0 max-lg:border-y-0 max-lg:p-4",
        modeColor,
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
        <div className="w-full max-w-4xl">
          <h2 className="mt-4 text-center text-lg font-semibold text-foreground max-lg:text-white lg:text-2xl">
            {t("quiz.chooseLanguageTitle")}
          </h2>
          {hiddenLanguageName ? (
            <p className="mt-2 text-center text-xs leading-5 text-foreground/65 max-lg:text-white/80 lg:text-sm">
              {t("quiz.hiddenSiteLanguageHint", {
                language: hiddenLanguageName,
              })}
            </p>
          ) : null}
          {locked ? (
            <p className="mt-2 text-center text-xs leading-5 text-foreground/65 max-lg:text-white/80 lg:text-sm">
              <span className={cn(canUseSuperWater(locale) && "font-super-water")}>
                {formatSuperWaterText(locale, t("quiz.loadingDescription"))}
              </span>
            </p>
          ) : null}

          <div className="mt-6 flex min-h-0 flex-col items-center">
            <div className="w-full min-h-0 overflow-y-auto rounded-md border border-white/10 bg-black p-2 lg:h-[420px]">
              {languageStats.length > 0 ? (
                <div className="grid grid-cols-1 gap-2">
                  {languageStats.map((language) => (
                    <button
                      key={language.code}
                      type="button"
                      disabled={locked}
                      aria-pressed={selectedLanguage === language.code}
                      onClick={() => onSelect(language.code)}
                      className={cn(
                        "flex cursor-pointer items-center justify-between rounded-md border border-black/10 bg-white p-3 text-left text-sm font-semibold text-black transition-colors hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-60 lg:p-4 lg:text-base",
                        selectedLanguage === language.code &&
                          "border-black/40 bg-neutral-100",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-black">
                        <LanguageFlag code={language.code} />
                        <span className="truncate">
                          {getLanguageDisplayName(language.code, locale)}
                        </span>
                      </span>
                      <Badge className="border-transparent bg-black/10 text-black">
                        {formatCards(locale, language.count)}
                      </Badge>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex h-full min-h-[220px] items-center justify-center px-4 text-center">
                  <div className="max-w-md">
                    <p className="text-base font-semibold text-foreground max-lg:text-white">
                      {t("quiz.noPracticeLanguagesTitle")}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-foreground/70 max-lg:text-white/80">
                      {t("quiz.noPracticeLanguagesDescription")}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {onBack ? (
            <div className="mt-5 flex justify-center">
              <Button
                variant="ghost"
                disabled={locked}
                className="text-foreground hover:bg-background-muted hover:text-foreground max-lg:text-white max-lg:hover:bg-white/10 max-lg:hover:text-white"
                onClick={onBack}
              >
                {t("common.back")}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function CountSelection({
  mode,
  availableCount,
  selectedCount,
  locked = false,
  onPrepare,
  onSelect,
}: {
  mode: PracticeMode;
  availableCount: number;
  selectedCount: number | null;
  locked?: boolean;
  onPrepare?: (count: number) => void;
  onSelect: (
    count: number,
    options?: { startSplashAlreadyShown?: boolean },
  ) => void;
  onBack?: () => void;
}) {
  const { locale } = useLocale();
  const t = useT();
  const useSuperWater = canUseSuperWater(locale);
  const showChestTiers = mode === "active";
  const [launch, setLaunch] = useState<CountLaunch | null>(null);
  const [showLaunchSplash, setShowLaunchSplash] = useState(false);
  const [hideLaunchCover, setHideLaunchCover] = useState(false);
  const [hideCountSelection, setHideCountSelection] = useState(false);
  const [introPhase, setIntroPhase] = useState<CountIntroPhase>("intro");
  const [introStarted, setIntroStarted] = useState(false);
  const [dimLockedOptions, setDimLockedOptions] = useState(false);
  const [scatterMotion, setScatterMotion] = useState<Record<number, CountScatterMotion>>({});
  const launchTimerRef = useRef<number | null>(null);
  const scatterFrameRef = useRef<number | null>(null);

  useEffect(() => {
    let frameId: number | null = null;
    let cancelled = false;

    const startWhenPageEntryIsFinished = () => {
      if (cancelled) return;

      if (document.documentElement.dataset.routeTransition) {
        frameId = window.requestAnimationFrame(startWhenPageEntryIsFinished);
        return;
      }

      // Give the route shell two paints after its curtain is gone. The intro
      // stays mounted but invisible until this point, so route-content
      // measurement cannot deadlock while the animation is being prepared.
      frameId = window.requestAnimationFrame(() => {
        frameId = window.requestAnimationFrame(() => {
          if (!cancelled) setIntroStarted(true);
        });
      });
    };

    frameId = window.requestAnimationFrame(startWhenPageEntryIsFinished);

    return () => {
      cancelled = true;
      if (frameId !== null) window.cancelAnimationFrame(frameId);
    };
  }, []);

  useEffect(() => {
    if (!introStarted) return;

    const buttonsTimer = window.setTimeout(
      () => setIntroPhase("buttons"),
      COUNT_INTRO_HOLD_DURATION_MS,
    );
    const closeTimer = window.setTimeout(
      () => setIntroPhase("closing"),
      COUNT_INTRO_HOLD_DURATION_MS + COUNT_BUTTONS_ENTER_TOTAL_DURATION_MS,
    );
    const readyTimer = window.setTimeout(
      () => setIntroPhase("ready"),
      COUNT_INTRO_HOLD_DURATION_MS +
        COUNT_BUTTONS_ENTER_TOTAL_DURATION_MS +
        COUNT_INTRO_EXIT_DURATION_MS,
    );

    return () => {
      window.clearTimeout(buttonsTimer);
      window.clearTimeout(closeTimer);
      window.clearTimeout(readyTimer);
    };
  }, [introStarted]);

  useEffect(() => {
    if (introPhase !== "ready") {
      setDimLockedOptions(false);
      return;
    }

    let frameId: number | null = null;
    const firstFrameId = window.requestAnimationFrame(() => {
      frameId = window.requestAnimationFrame(() => {
        setDimLockedOptions(true);
      });
    });

    return () => {
      window.cancelAnimationFrame(firstFrameId);
      if (frameId !== null) window.cancelAnimationFrame(frameId);
    };
  }, [introPhase]);

  useEffect(
    () => () => {
      if (launchTimerRef.current !== null) {
        window.clearTimeout(launchTimerRef.current);
      }
      if (scatterFrameRef.current !== null) {
        window.cancelAnimationFrame(scatterFrameRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!launch) {
      setScatterMotion({});
      return;
    }

    const bodies = launch.scatter.map((item) => ({
      ...item,
      x: 0,
      y: 0,
      rotation: 0,
      velocityX: item.velocityX,
      velocityY: item.velocityY,
      rotationVelocity: item.rotationVelocity,
    }));
    let lastTimestamp: number | null = null;

    const tick = (timestamp: number) => {
      if (lastTimestamp === null) {
        lastTimestamp = timestamp;
      }

      const delta = Math.min((timestamp - lastTimestamp) / 1000, 0.032);
      lastTimestamp = timestamp;

      const nextMotion: Record<number, CountScatterMotion> = {};
      for (const body of bodies) {
        body.velocityY += 1850 * delta;
        body.velocityX *= 0.998;
        body.rotationVelocity *= 0.995;
        body.x += body.velocityX * delta;
        body.y += body.velocityY * delta;
        body.rotation += body.rotationVelocity * delta;

        if (body.y >= body.floorY) {
          body.y = body.floorY;
          body.velocityY *= -0.18;
          body.velocityX *= 0.86;
          body.rotationVelocity *= 0.82;
        }

        nextMotion[body.count] = {
          x: body.x,
          y: body.y,
          rotation: body.rotation,
        };
      }

      setScatterMotion(nextMotion);
      scatterFrameRef.current = window.requestAnimationFrame(tick);
    };

    scatterFrameRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (scatterFrameRef.current !== null) {
        window.cancelAnimationFrame(scatterFrameRef.current);
      }
    };
  }, [launch]);

  function handleSelect(count: number, colorClass: string, button: HTMLButtonElement) {
    if (launch) return;

    const bounds = button.getBoundingClientRect();
    const scaleX = window.innerWidth / bounds.width;
    const scaleY = window.innerHeight / bounds.height;
    const contentScale = Math.min(scaleX, scaleY);
    const chestTiers = showChestTiers ? getChestPreviewPairForCount(count) : undefined;
    const targetX = window.innerWidth / 2 - (bounds.left + bounds.width / 2);
    const targetY = window.innerHeight / 2 - (bounds.top + bounds.height / 2);

    setLaunch({
      count,
      colorClass,
      left: bounds.left,
      top: bounds.top,
      width: bounds.width,
      height: bounds.height,
      scaleX,
      scaleY,
      // Keep the copy proportional while letting it grow with the cover.
      contentScale,
      contentScaleX: contentScale / scaleX,
      contentScaleY: contentScale / scaleY,
      chestTiers,
      targetX,
      targetY,
      scatter: QUIZ_COUNT_OPTIONS.map((option) => ({
        count: option,
        velocityX: (Math.random() < 0.5 ? -1 : 1) * (340 + Math.random() * 120),
        velocityY: -(620 + Math.random() * 120),
        rotationVelocity: (Math.random() < 0.5 ? -1 : 1) * (220 + Math.random() * 110),
        floorY: 180 + Math.random() * 85,
      })),
    });
    onPrepare?.(count);
    setHideLaunchCover(false);
    setHideCountSelection(false);
    launchTimerRef.current = window.setTimeout(() => {
      setShowLaunchSplash(true);
      launchTimerRef.current = null;
    }, COUNT_SELECTION_COVER_DURATION_MS);
  }

  return (
    <div
      data-quiz-count-selection
      data-quiz-count-ready={introStarted && introPhase === "ready" ? "true" : undefined}
      data-quiz-count-launching={launch ? "true" : undefined}
      className={cn(
        "relative isolate flex h-full min-h-[calc(100dvh-var(--app-header-height))] w-full flex-col overflow-hidden bg-background-card",
        launch && "overflow-visible",
        hideCountSelection && "pointer-events-none opacity-0",
      )}
    >
      {introPhase !== "ready" ? (
        <div
          data-quiz-count-intro
          className={cn(
            "quiz-count-intro fixed inset-0 z-[100] min-h-[100dvh] text-white",
            mode === "active" ? "bg-action-learn" : "bg-action-learned",
            useSuperWater && "font-super-water",
            !introStarted && "quiz-count-intro--pending",
            introPhase === "closing" && "quiz-count-intro--closing",
          )}
        >
          <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
            <div className="flex w-full max-w-4xl flex-col items-center gap-5 sm:gap-7">
              <h2
                className={cn(
                  "max-w-4xl text-[clamp(2.75rem,8vw,6.5rem)] font-bold leading-[0.95]",
                  introStarted && "mission-details-overlay__item",
                )}
                style={introStarted ? { animationDelay: "260ms" } : undefined}
              >
                {formatSuperWaterText(locale, t("quiz.chooseCountTitle"))}
              </h2>
              {locked ? (
                <p
                  className={cn(
                    "text-base font-semibold text-white/90 sm:text-xl",
                    useSuperWater && "font-super-water",
                    introStarted && "mission-details-overlay__item",
                  )}
                  style={introStarted ? { animationDelay: "520ms" } : undefined}
                >
                  {formatSuperWaterText(locale, t("quiz.loadingDescription"))}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {introStarted && introPhase !== "intro" ? <div className="quiz-count-options-enter relative z-[110] grid min-h-0 flex-1 grid-cols-2">
        {QUIZ_COUNT_OPTIONS.map((count, index) => {
          const unavailable = locked || count > availableCount;
          const disabled =
            unavailable ||
            Boolean(launch) ||
            introPhase !== "ready";
          const previewPair = showChestTiers
            ? getChestPreviewPairForCount(count)
            : undefined;
          const colorClass = getQuizCountButtonColor(count);

          return (
            <button
              key={count}
              type="button"
              disabled={disabled}
              onClick={(event) => handleSelect(count, colorClass, event.currentTarget)}
              className={cn(
                "pointer-events-auto flex flex-col items-center justify-center gap-1 border border-white/10 p-6 text-center text-white transition-[background-color,border-color,color,filter,opacity] duration-500 ease-out hover:brightness-110 disabled:cursor-not-allowed sm:p-8",
                colorClass,
                useSuperWater && "font-super-water",
                introPhase !== "ready" && "quiz-count-option-position-enter",
                launch && launch.count !== count && "relative z-[80] pointer-events-none disabled:opacity-100",
                launch && launch.count === count && "opacity-0",
              )}
              style={
                {
                  opacity:
                    !launch && introPhase === "ready" && dimLockedOptions
                      ? unavailable
                        ? 0.4
                        : 1
                      : undefined,
                  transition:
                    "opacity 500ms ease-out, background-color 500ms ease-out, border-color 500ms ease-out, color 500ms ease-out, filter 500ms ease-out",
                  "--quiz-count-option-delay": `${index * COUNT_BUTTON_STAGGER_DURATION_MS}ms`,
                  ...(launch && launch.count !== count
                    ? {
                        transform: `translate3d(${scatterMotion[count]?.x ?? 0}px, ${scatterMotion[count]?.y ?? 0}px, 0) rotate(${scatterMotion[count]?.rotation ?? 0}deg)`,
                        transformOrigin: "50% 70%",
                        willChange: "transform",
                      }
                    : {}),
                } as CSSProperties
              }
            >
                <span className="inline-block -translate-y-1 text-2xl font-medium uppercase tracking-wide opacity-85 sm:-translate-y-2 sm:text-4xl">
                  {formatSuperWaterUppercaseText(locale, t("quiz.countLabel"))}
                </span>
              <span className={QUIZ_COUNT_IMAGE_CIRCLE_CLASS}>
                <Image
                  src={QUIZ_COUNT_IMAGE_PATHS[count] ?? QUIZ_COUNT_IMAGE_PATHS[10]}
                  alt={String(count)}
                  width={384}
                  height={275}
                  className="h-auto w-full object-contain"
                />
              </span>
              {showChestTiers && previewPair ? (
                <div className="mt-4 flex w-full translate-y-1 items-start justify-center gap-1 sm:mt-5 sm:translate-y-2 sm:gap-3">
                  {previewPair.map((tier) => (
                    <span
                      key={tier}
                      className="flex w-1/2 max-w-40 items-center justify-center sm:max-w-56"
                    >
                      <ChestIcon tier={tier} className="size-14 shrink-0 sm:size-24" />
                    </span>
                  ))}
                </div>
              ) : null}
            </button>
          );
        })}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 z-30 flex size-[clamp(7rem,18vw,10rem)] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-full text-white"
          data-quiz-learning-count
          aria-label={`${formatNumber(locale, availableCount)} ${t("quiz.countLabel")}`}
        >
          <span
            className={cn(
              "quiz-count-option-enter flex flex-col items-center justify-center gap-1 text-[clamp(2rem,5.5vw,3.75rem)] font-bold leading-none",
              useSuperWater && "font-super-water",
            )}
            style={{
              "--quiz-count-option-delay": `${COUNT_CENTER_ENTER_DELAY_MS}ms`,
            } as CSSProperties}
          >
            <Image
              src="/quiz/cards_icon3.webp"
              alt=""
              width={128}
              height={128}
              className="size-[clamp(4rem,9vw,6rem)] shrink-0 object-contain"
              aria-hidden="true"
            />
            <span>{formatNumber(locale, availableCount)}</span>
          </span>
        </div>
      </div> : null}
      {launch && !hideLaunchCover
        ? createPortal(
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none fixed z-[70] flex flex-col items-center justify-center gap-1 border border-white/10 text-center text-white animate-quiz-count-cover",
                launch.colorClass,
                useSuperWater && "font-super-water",
              )}
              style={{
                left: launch.left,
                top: launch.top,
                width: launch.width,
                height: launch.height,
                "--quiz-count-cover-x": `${launch.targetX}px`,
                "--quiz-count-cover-y": `${launch.targetY}px`,
                "--quiz-count-cover-scale-x": launch.scaleX,
                "--quiz-count-cover-scale-y": launch.scaleY,
                "--quiz-count-cover-content-scale-x": launch.contentScaleX,
                "--quiz-count-cover-content-scale-y": launch.contentScaleY,
              } as CSSProperties}
            >
              <div className="animate-quiz-count-cover-copy flex flex-col items-center justify-center gap-1">
                <span className="inline-block -translate-y-1 text-2xl font-medium uppercase tracking-wide opacity-85 sm:-translate-y-2 sm:text-4xl">
                  {formatSuperWaterUppercaseText(locale, t("quiz.countLabel"))}
                </span>
                <span className={QUIZ_COUNT_IMAGE_CIRCLE_CLASS}>
                  <Image
                    src={QUIZ_COUNT_IMAGE_PATHS[launch.count] ?? QUIZ_COUNT_IMAGE_PATHS[10]}
                    alt={String(launch.count)}
                    width={384}
                    height={275}
                    className="h-auto w-full object-contain"
                  />
                </span>
                {launch.chestTiers ? (
                  <div className="mt-4 flex w-full translate-y-1 items-start justify-center gap-1 sm:mt-5 sm:translate-y-2 sm:gap-3">
                    {launch.chestTiers.map((tier) => (
                      <span
                        key={tier}
                        className="flex w-1/2 max-w-40 items-center justify-center sm:max-w-56"
                      >
                        <ChestIcon tier={tier} className="size-14 shrink-0 sm:size-24" />
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
      {launch && showLaunchSplash ? (
        <QuizStartSplash
          onCovered={() => {
            setHideLaunchCover(true);
            setHideCountSelection(true);
          }}
          onComplete={() => {
            onSelect(launch.count, { startSplashAlreadyShown: true });
          }}
        />
      ) : null}
    </div>
  );
}

type CountLaunch = {
  count: number;
  colorClass: string;
  left: number;
  top: number;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  contentScale: number;
  contentScaleX: number;
  contentScaleY: number;
  chestTiers?: ChestTier[];
  targetX: number;
  targetY: number;
  scatter: Array<{
    count: number;
    velocityX: number;
    velocityY: number;
    rotationVelocity: number;
    floorY: number;
  }>;
};

type CountIntroPhase = "intro" | "buttons" | "closing" | "ready";

type CountScatterMotion = {
  x: number;
  y: number;
  rotation: number;
};

function QuizProgressHeader({
  mode,
  item,
}: {
  mode: PracticeMode;
  item: QuizItem;
}) {
  const { locale } = useLocale();
  const t = useT();
  const style = TIER_STYLES[item.card.tier];
  const bonusCopy = getBonusCopy(locale);
  const bonusLabel = item.isBonus
    ? item.bonusQuestion.kind === "matching"
      ? `${bonusCopy.intro} · ${bonusCopy.matchingTitle}`
      : item.bonusQuestion.kind === "sentence-order"
        ? `${bonusCopy.intro} · ${bonusCopy.sentenceTitle}`
        : item.bonusQuestion.kind === "category-sort"
          ? `${bonusCopy.intro} · ${bonusCopy.categoryTitle}`
          : `${bonusCopy.intro} · ${bonusCopy.imposterTitle}`
    : null;

  return (
    <div
      className="rounded-lg border border-transparent bg-transparent p-3 max-sm:p-2 sm:p-5 max-lg:hidden"
      data-quiz-progress-header
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Badge className={cn("border-transparent", style.text)}>
          {bonusLabel ?? (item.questionType === "text"
            ? t("quiz.learningQuizBadge")
            : item.questionType === "definition"
              ? t("quiz.definitionBadge")
            : item.questionType === "sentence-completion"
              ? t("quiz.sentenceCompletionBadge")
              : item.questionType === "group"
                ? t("quiz.groupMeaningPrompt")
              : item.questionType === "listening"
                ? t("quiz.listeningBadge")
                : item.questionType === "true-false"
                  ? t("games.wordChallenge.title")
                  : mode === "learned"
                    ? t("quiz.reviewBadge")
                    : t("quiz.activeBadgeWithTier", { tier: item.card.tier }))}
        </Badge>
      </div>
    </div>
  );
}

export function MobileQuizTopBar({
  currentIndex,
  total,
  questionPrompt,
  practiceItem,
  practiceItemRevealed = false,
  questionPromptAccent = false,
  questionPromptIsBonus = false,
  onExit,
  entryAnimated = false,
}: {
  currentIndex: number;
  total: number;
  questionPrompt: string | null;
  practiceItem?: NormalQuizItem;
  practiceItemRevealed?: boolean;
  questionPromptAccent?: boolean;
  questionPromptIsBonus?: boolean;
  onExit: () => void;
  entryAnimated?: boolean;
}) {
  const { locale } = useLocale();
  const t = useT();
  const quizProgress = Math.min(100, ((currentIndex + 1) / total) * 100);

  return (
    <>
      <div
        className={cn(
          "fixed inset-x-0 top-0 z-[60] flex h-16 items-center gap-3 bg-background px-4 text-white lg:hidden",
          entryAnimated && "mission-details-overlay__item",
        )}
        data-quiz-first-question-topbar={entryAnimated ? "true" : undefined}
        data-mobile-quiz-top-bar
      >
        <button
          type="button"
          onClick={onExit}
          aria-label={t("quiz.exit")}
          data-mobile-back-close
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <X className="size-6" aria-hidden="true" />
        </button>

        <div
          className="min-w-0 flex-1"
          role="progressbar"
          aria-label={`${currentIndex + 1} / ${total}`}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={currentIndex + 1}
          data-quiz-session-progress
        >
          <div className="relative mr-[14px]">
            <Progress
              value={quizProgress}
              className="h-[18px] rounded-full bg-[#262626]"
              indicatorClassName="bg-amber-400 transition-[width] duration-300 ease-out"
              indicatorOverlayClassName="left-[5px] right-[5px] top-[calc(50%_-_3px)] bottom-auto h-[5px] -translate-y-1/2 rounded-full bg-white/50"
            />
          </div>
        </div>

      </div>

      {questionPrompt || practiceItem ? (
        <div
          className={cn(
            "fixed inset-x-0 top-[var(--app-header-height)] z-[55] flex h-14 items-center bg-background px-4 py-1.5 lg:hidden",
            entryAnimated && "mission-details-overlay__item",
          )}
          data-mobile-quiz-question-prompt
        >
          {practiceItem ? (
            <QuizPracticeSwipePrompt item={practiceItem} isRevealed={practiceItemRevealed} />
          ) : (
          <div className="flex w-fit max-w-full items-center gap-2">
            <p
              className={cn(
                "line-clamp-2 min-w-0 max-w-[calc(100vw_-_2.5rem)] flex-none translate-y-[1px] text-left text-xl font-bold leading-none",
                questionPromptIsBonus
                  ? "text-amber-400"
                  : questionPromptAccent
                    ? "text-action-learned"
                    : "text-foreground",
                canUseSuperWater(locale) && "font-super-water",
              )}
              data-quiz-mobile-prompt
            >
              {formatSuperWaterText(locale, questionPrompt ?? "")}
            </p>
            {questionPromptAccent ? (
              <span className="flex size-7 shrink-0 items-center justify-center">
                <Image
                  src="/card-status/kart_ogrenildi_madalyasi.webp"
                  alt=""
                  width={28}
                  height={28}
                  className="size-7 object-contain"
                  aria-hidden="true"
                />
              </span>
            ) : null}
            {questionPromptIsBonus ? (
              <span className="flex size-7 shrink-0 items-center justify-center">
                <ScoreIcon size={26} className="size-[26px]" />
              </span>
            ) : null}
          </div>
          )}
        </div>
      ) : null}

    </>
  );
}

function QuizCounter({
  currentIndex,
  total,
}: {
  currentIndex: number;
  total: number;
}) {
  return (
    <div className="flex flex-col items-center gap-2" data-quiz-counter>
      <span className="text-2xl font-bold text-foreground max-lg:hidden">
        {currentIndex + 1} / {total}
      </span>
    </div>
  );
}

function QuizRerollButton({
  action,
  hidden = false,
  className,
}: {
  action: QuizRerollAction;
  hidden?: boolean;
  className?: string;
}) {
  const { locale } = useLocale();
  const t = useT();

  return (
    <div
      className={cn(
        "quiz-action-depth quiz-action-depth--reroll w-full min-w-0 flex-1",
        (action.disabled || hidden) && "quiz-action-depth--locked",
        className,
      )}
      data-quiz-action-hidden={hidden}
    >
      <button
        type="button"
        onClick={action.onReroll}
        disabled={action.disabled || hidden}
        className="quiz-action-scale inline-flex h-9 min-h-9 w-full items-center justify-center gap-2 rounded-md bg-[#22c987] px-3 py-1.5 text-sm font-bold text-white transition-[transform,filter] duration-200 hover:brightness-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-100 sm:text-base"
        aria-label={t("quiz.rerollQuestion")}
        data-quiz-action-hidden={hidden}
        data-quiz-reroll
      >
        {action.loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-4" aria-hidden="true" />}
        <span className="min-w-0">{t("quiz.rerollQuestion")}</span>
        <span className="inline-flex shrink-0 items-center gap-0.5">
          <span className={cn(canUseSuperWater(locale) && "font-super-water")}>
            {formatSuperWaterText(locale, String(GEM_COSTS.rerollQuestion.amount))}
          </span>
          <Image src={GEM_ASSETS.green} alt="" width={22} height={22} className="size-[22px] object-contain" />
        </span>
      </button>
    </div>
  );
}

function QuizQuestionActionRow({
  onSkip,
  skipDisabled,
  rerollAction,
  className,
}: {
  onSkip: () => void;
  skipDisabled: boolean;
  rerollAction?: QuizRerollAction;
  className?: string;
}) {
  return (
    <QuizMobileActionPortal withinTransition>
      <div
        className={cn("mt-1 flex w-full gap-2 sm:mt-2", className)}
        data-quiz-question-actions
        data-quiz-bottom-actions
        data-quiz-reroll-action
      >
        <QuizSkipButton
          className="min-w-0 flex-1"
          disabled={skipDisabled}
          onClick={onSkip}
        />
        {rerollAction ? <QuizRerollButton action={rerollAction} /> : null}
      </div>
    </QuizMobileActionPortal>
  );
}

export function GroupQuestion({
  item,
  showingAnswer,
  selectedAnswer,
  onAnswer,
  correctAnswerPlaybackRate = 1,
  onSkip,
  rerollAction,
  onNext,
  showNextButton = true,
}: {
  item: GroupQuizItem;
  showingAnswer: boolean;
  selectedAnswer?: string | null;
  onAnswer: (answer: string, isCorrect: boolean) => void;
  correctAnswerPlaybackRate?: number;
  onSkip: () => void;
  rerollAction?: QuizRerollAction;
  onNext: () => void;
  showNextButton?: boolean;
}) {
  const { locale } = useLocale();
  const t = useT();
  const { question } = item;
  const nativeLocale = getStudyLocale(item.card.language, locale);
  const nativeTerm = getCardTranslation(item.card, nativeLocale);
  useSpeakTextAfterEntry(nativeTerm, nativeLocale);

  return (
    <div
      className="animate-screen-pop flex w-full flex-col gap-3 rounded-lg border border-transparent bg-transparent p-0 lg:gap-4 lg:p-8"
      data-quiz-question-content="group"
    >
      <p className="text-center text-sm font-semibold text-white max-lg:hidden">
        {formatSuperWaterText(locale, t("quiz.groupMeaningPrompt"))}
      </p>

      <div className="relative translate-y-[42px] mx-auto flex w-full max-w-xl items-center justify-center border-b border-[#AAAAAA] px-1 pb-2 sm:translate-y-[38px]">
        <div className="flex items-center justify-center gap-2">
          <h2 className="font-display text-3xl font-semibold leading-none text-white sm:text-4xl lg:text-5xl">
            {formatSuperWaterText(locale, nativeTerm)}
          </h2>
          <button
            type="button"
            onClick={() => speakText(nativeTerm, nativeLocale)}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground max-sm:size-8"
            aria-label={`${nativeTerm} ${t("cards.speak")}`}
            title={t("cards.speak")}
          >
            <Volume2 className="size-5 max-sm:size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="relative top-[52px] grid grid-cols-2 gap-2 sm:gap-3">
        {question.options.map((option) => {
          // The prompt is shown in the user's native/UI language; each choice
          // is the target-language word represented by that group image.
          const optionAnswer = option.card.term;
          const isCorrectOption = option.isCorrect;
          const isSelectedOption = showingAnswer && selectedAnswer === optionAnswer;
          const feedback = showingAnswer
            ? isCorrectOption
              ? "correct"
              : isSelectedOption
                ? "incorrect"
                : "incorrect-revealed"
            : undefined;
          return (
            <QuizWordButton
              key={`${option.card.id}-${feedback ?? "idle"}`}
              type="button"
              data-quiz-group-option={option.card.id}
              onPressStart={() => playQuizAnswerPressSound(isCorrectOption, correctAnswerPlaybackRate)}
              onClick={() => onAnswer(optionAnswer, isCorrectOption)}
              disabled={showingAnswer}
              wordType={showingAnswer ? "inactive" : isCorrectOption ? "correct" : "incorrect"}
              feedback={feedback}
              className="min-h-[6.75rem] flex-col gap-1.5 px-2 py-2 text-center text-xl font-bold leading-tight disabled:cursor-default sm:min-h-[7.5rem] sm:text-2xl"
            >
              <span className="line-clamp-2">
                {formatSuperWaterText(locale, optionAnswer)}
              </span>
              <Image
                src={CARD_GROUP_IMAGE_PATHS[option.group.id]}
                alt=""
                width={112}
                height={112}
                unoptimized
                className="mx-auto block size-20 shrink-0 object-contain sm:size-24"
                aria-hidden="true"
              />
            </QuizWordButton>
          );
        })}
      </div>

      <QuizQuestionActionRow
        skipDisabled={showingAnswer}
        rerollAction={rerollAction}
        onSkip={onSkip}
      />

      <div className="mt-1 min-h-10 sm:mt-2" data-quiz-next-slot>
        <Button
          className={cn(
            "w-full bg-brand hover:bg-brand-hover max-lg:hidden",
            (!showingAnswer || !showNextButton) && "invisible pointer-events-none",
          )}
          data-quiz-next-button
          disabled={!showingAnswer || !showNextButton}
          onClick={onNext}
        >
          {t("quiz.nextCard")}
        </Button>
      </div>
    </div>
  );
}

export function ListeningQuestion({
  item,
  showingAnswer,
  selectedAnswer,
  onAnswer,
  correctAnswerPlaybackRate = 1,
  onSkip,
  rerollAction,
  onNext,
  showNextButton = true,
}: {
  item: ListeningQuizItem;
  showingAnswer: boolean;
  selectedAnswer?: string | null;
  onAnswer: (answer: string, isCorrect: boolean) => void;
  correctAnswerPlaybackRate?: number;
  onSkip: () => void;
  rerollAction?: QuizRerollAction;
  onNext: () => void;
  showNextButton?: boolean;
}) {
  const t = useT();
  const [character] = useState(() => getRandomQuizCharacter());
  const { pronunciation } = useCardPronunciation(item.card);
  const voiceProfile = getCharacterVoiceProfile(character);
  useSpeakQuizTermAfterEntry(item.card, voiceProfile);

  return (
    <div
      className="animate-screen-pop relative top-2 flex w-full flex-col gap-3 rounded-lg border border-transparent bg-transparent p-0 sm:top-3 lg:gap-4 lg:p-8"
      data-quiz-question-content="listening"
    >
      <QuizSpeechBubble
        character={character}
        term={pronunciation || "..."}
        spokenTerm={item.card.term}
        language={item.card.language}
        speakerPosition="left"
        speakerLayout="stacked"
        termClassName="!text-lg sm:!text-xl"
        speakerClassName="!size-14 !rounded-full !bg-orange-500 max-sm:!size-12"
        speakerIconClassName="!size-7 max-sm:!size-6"
        largeCharacter
      />

      <div className="relative top-[30px] flex flex-col gap-2 sm:gap-3">
        {item.question.options.map((option) => {
          const isCorrectOption = option === item.question.correctAnswer;
          const isSelectedOption = showingAnswer && selectedAnswer === option;
          const feedback = showingAnswer
            ? isCorrectOption
              ? "correct"
              : isSelectedOption
                ? "incorrect"
                : "incorrect-revealed"
            : undefined;

          return (
            <QuizWordButton
              key={`${option}-${feedback ?? "idle"}`}
              type="button"
              data-quiz-listening-option={option}
              onPressStart={() => playQuizAnswerPressSound(isCorrectOption, correctAnswerPlaybackRate)}
              onClick={() => onAnswer(option, isCorrectOption)}
              disabled={showingAnswer}
              wordType={showingAnswer ? "inactive" : isCorrectOption ? "correct" : "incorrect"}
              feedback={feedback}
              className="min-h-[4.5rem] items-center justify-center px-3 py-2 text-center text-base font-semibold disabled:cursor-default sm:min-h-[5.25rem]"
            >
              {option}
            </QuizWordButton>
          );
        })}
      </div>

      <QuizQuestionActionRow
        skipDisabled={showingAnswer}
        rerollAction={rerollAction}
        onSkip={onSkip}
      />

      <div className="mt-1 min-h-10 sm:mt-2" data-quiz-next-slot>
        <Button
          className={cn(
            "w-full bg-brand hover:bg-brand-hover max-lg:hidden",
            (!showingAnswer || !showNextButton) && "invisible pointer-events-none",
          )}
          data-quiz-next-button
          disabled={!showingAnswer || !showNextButton}
          onClick={onNext}
        >
          {t("quiz.nextCard")}
        </Button>
      </div>
    </div>
  );
}

export function ChoiceQuestion({
  item,
  showingAnswer,
  selectedAnswer,
  correctAnswerPlaybackRate = 1,
  showPrompt = true,
  promptClassName,
  onAnswer,
  onSkip,
  rerollAction,
  onNext,
  showNextButton = true,
}: {
  item: ChoiceQuizItem;
  showingAnswer: boolean;
  selectedAnswer?: string | null;
  correctAnswerPlaybackRate?: number;
  showPrompt?: boolean;
  promptClassName?: string;
  onAnswer: (answer: string, isCorrect: boolean) => void;
  onSkip: () => void;
  rerollAction?: QuizRerollAction;
  onNext: () => void;
  showNextButton?: boolean;
}) {
  const t = useT();
  const question = item.question;
  const [character] = useState(() => getRandomQuizCharacter());
  useSpeakQuizTermAfterEntry(item.card, getCharacterVoiceProfile(character));

  return (
    <div
      className="animate-screen-pop flex w-full flex-col gap-3 rounded-lg border border-transparent bg-transparent p-0 lg:gap-4 lg:p-8"
      data-quiz-question-content="choice"
    >
      {showPrompt ? (
        <p
          className={cn(
            "text-center text-sm font-semibold text-white",
            promptClassName,
          )}
        >
          {t("quiz.recallPrompt")}
        </p>
      ) : null}
      <QuizSpeechBubble
        character={character}
        term={item.card.term}
        language={item.card.language}
        largeCharacter
      />

      <div className="relative top-[60px] grid grid-cols-2 gap-2 sm:gap-3">
        {question.options.map((option) => {
          const isCorrectOption = option === question.correctAnswer;
          const isSelectedOption = showingAnswer && selectedAnswer === option;
          const feedback = showingAnswer
            ? isCorrectOption
              ? "correct"
              : isSelectedOption
                ? "incorrect"
                : "incorrect-revealed"
            : undefined;

          return (
            <QuizWordButton
              key={`${option}-${feedback ?? "idle"}`}
              type="button"
              data-quiz-option={option}
              onPressStart={() => playQuizAnswerPressSound(isCorrectOption, correctAnswerPlaybackRate)}
              onClick={() => onAnswer(option, isCorrectOption)}
              disabled={showingAnswer}
              wordType={showingAnswer ? "inactive" : isCorrectOption ? "correct" : "incorrect"}
              feedback={feedback}
              className={cn(
                "min-h-[4.5rem] items-center justify-center px-3 py-2 text-center text-base font-semibold disabled:cursor-default sm:min-h-[5.25rem] lg:min-h-20 lg:py-3 lg:text-base",
              )}
            >
              {option}
            </QuizWordButton>
          );
        })}
      </div>

      <QuizQuestionActionRow
        skipDisabled={showingAnswer}
        rerollAction={rerollAction}
        onSkip={onSkip}
      />

      <div className="mt-1 min-h-10 sm:mt-2" data-quiz-next-slot>
        <Button
          className={cn(
            "w-full bg-brand hover:bg-brand-hover max-lg:hidden",
            (!showingAnswer || !showNextButton) && "invisible pointer-events-none",
          )}
          data-quiz-next-button
          disabled={!showingAnswer || !showNextButton}
          onClick={onNext}
        >
          {t("quiz.nextCard")}
        </Button>
      </div>
    </div>
  );
}

export function DefinitionQuestion({
  item,
  showingAnswer,
  selectedAnswer,
  onAnswer,
  correctAnswerPlaybackRate = 1,
  onSkip,
  rerollAction,
  onNext,
  showNextButton = true,
  isFirstQuestion = false,
}: {
  item: DefinitionQuizItem;
  showingAnswer: boolean;
  selectedAnswer?: string | null;
  onAnswer: (answer: string, isCorrect: boolean) => void;
  correctAnswerPlaybackRate?: number;
  onSkip: () => void;
  rerollAction?: QuizRerollAction;
  onNext: () => void;
  showNextButton?: boolean;
  isFirstQuestion?: boolean;
}) {
  const { locale } = useLocale();
  const t = useT();
  const question = item.question;
  useSpeakQuizTermAfterEntry(item.card);

  return (
      <div
        className="animate-screen-pop flex w-full flex-col items-center gap-3 rounded-lg border border-transparent bg-transparent p-0 lg:gap-4 lg:p-8"
        data-quiz-question-content="definition"
      >
      <div className="relative top-[20px] flex flex-col items-center gap-2">
        <p className={cn(
          "text-3xl font-bold leading-tight text-white sm:text-4xl lg:text-5xl",
          canUseSuperWater(locale) && "font-super-water",
        )}>
          {formatSuperWaterText(locale, t("quiz.definitionPrompt"))}
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => speakCardTerm(item.card.term, item.card.language)}
            className="inline-flex size-10 items-center justify-center rounded-md text-white transition-colors hover:bg-background-muted hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground max-sm:size-8"
            aria-label={`${item.card.term} ${t("cards.speak")}`}
            title={t("cards.speak")}
          >
            <Volume2 className="size-5 max-sm:size-4" aria-hidden="true" />
          </button>
          <h2 className="font-display text-4xl font-semibold leading-none text-white sm:text-5xl lg:text-7xl">
            {item.card.term}
          </h2>
        </div>
      </div>

      <div className="relative top-[60px] grid w-full grid-cols-1 gap-2 sm:gap-3">
        {question.options.map((option) => {
          const isCorrectOption = option === question.correctAnswer;
          const isSelectedOption = showingAnswer && selectedAnswer === option;
          const feedback = showingAnswer
            ? isCorrectOption
              ? "correct"
              : isSelectedOption
                ? "incorrect"
                : "incorrect-revealed"
            : undefined;

          return (
            <QuizWordButton
              key={`${option}-${feedback ?? "idle"}`}
              type="button"
              data-quiz-definition-option={option}
              onPressStart={() => playQuizAnswerPressSound(isCorrectOption, correctAnswerPlaybackRate)}
              onClick={() => onAnswer(option, isCorrectOption)}
              disabled={showingAnswer}
              wordType={showingAnswer ? "inactive" : isCorrectOption ? "correct" : "incorrect"}
              feedback={feedback}
              className="min-h-[4.5rem] items-center justify-center px-3 py-2 text-center text-xl font-semibold leading-tight disabled:cursor-default sm:min-h-[5.25rem] sm:text-2xl"
            >
              {option}
            </QuizWordButton>
          );
        })}
      </div>

      <QuizQuestionActionRow
        skipDisabled={showingAnswer}
        rerollAction={rerollAction}
        onSkip={onSkip}
      />

      <div className="mt-1 min-h-10 sm:mt-2" data-quiz-next-slot>
        <Button
          className={cn(
            "w-full bg-brand hover:bg-brand-hover max-lg:hidden",
            (!showingAnswer || !showNextButton) && "invisible pointer-events-none",
          )}
          data-quiz-next-button
          disabled={!showingAnswer || !showNextButton}
          onClick={onNext}
        >
          {t("quiz.nextCard")}
        </Button>
      </div>
      </div>
  );
}

export function SentenceCompletionQuestion({
  item,
  showingAnswer,
  isAiValidating,
  aiValidatingAnswer,
  selectedAnswer,
  answerAccepted,
  onAnswer,
  onSkip,
  rerollAction,
  onNext,
  showNextButton = true,
  mobileCard,
}: {
  item: SentenceCompletionQuizItem;
  showingAnswer: boolean;
  isAiValidating: boolean;
  aiValidatingAnswer: string | null;
  selectedAnswer: string | null;
  answerAccepted: boolean | null;
  onAnswer: (answer: string, isCorrect: boolean) => void;
  onSkip: () => void;
  rerollAction?: QuizRerollAction;
  onNext: () => void;
  showNextButton?: boolean;
  mobileCard?: ReactNode;
}) {
  const t = useT();
  const { question, character } = item;
  const characterName = getCharacterName(character, item.card.language);
  const completedSentence = completeSentence(question.sentenceWithBlank, question.correctAnswer);
  useSpeakTextAfterEntry(completedSentence, item.card.language);

  return (
    <div
      className="animate-screen-pop flex w-full flex-col gap-3 rounded-lg border border-transparent bg-transparent p-0 max-lg:translate-y-3 lg:gap-4 lg:p-8"
      data-quiz-question-content="sentence-completion"
    >
      <p className="text-center text-sm font-semibold text-white max-lg:hidden">
        {t("quiz.sentenceCompletionPrompt")}
      </p>

      <div className="flex w-full items-end gap-3">
        <div className="min-w-0 flex-1">
          <div className="relative -mb-1 h-32 w-32 sm:-mb-2 sm:h-36 sm:w-36">
            <Image
              src={character.imageSrc}
              alt={characterName}
              fill
              sizes="(max-width: 639px) 128px, 144px"
              unoptimized
              decoding="async"
              className="object-contain object-bottom"
            />
          </div>
          <div className="relative min-h-20 rounded-2xl border-[3px] border-[#AAAAAA] bg-background-card px-4 py-3 text-left before:absolute before:left-12 before:-top-2 before:size-3 before:rotate-45 before:border-l-[3px] before:border-t-[3px] before:border-[#AAAAAA] before:bg-background-card">
            <p
              className="relative text-lg font-semibold leading-relaxed text-white sm:text-xl"
              data-quiz-sentence
            >
              {question.sentenceWithBlank}
            </p>
          </div>
        </div>
        {mobileCard ? <div className="flex shrink-0 items-end justify-center lg:hidden">{mobileCard}</div> : null}
      </div>

      <div className="relative top-8 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        {question.options.map((option) => {
          const isCorrectOption = option === question.correctAnswer;
          const isSelectedOption = option === selectedAnswer;
          const isValidatingOption = isAiValidating && option === aiValidatingAnswer;
          const feedback = !showingAnswer
            ? isSelectedOption
              ? "selected"
              : "idle"
            : isSelectedOption
              ? answerAccepted
                ? "correct"
                : "incorrect"
              : !answerAccepted && isCorrectOption
                ? "correct"
                : "muted";

          return (
            <QuizWordButton
              key={`${option}-${feedback}`}
              type="button"
              data-quiz-sentence-option={option}
              onClick={() => onAnswer(option, isCorrectOption)}
              disabled={showingAnswer || isAiValidating}
              wordType={showingAnswer ? "inactive" : isCorrectOption ? "correct" : "incorrect"}
              feedback={feedback}
              className={cn(
                "min-h-[5.25rem] items-center justify-center px-2 py-2 text-center text-sm font-semibold sm:min-h-24 sm:px-3 sm:text-base",
              )}
            >
              {isValidatingOption ? (
                <Loader2
                  className="mx-auto size-5 animate-spin"
                  data-quiz-sentence-option-loading
                  aria-label={t("quiz.aiValidating")}
                />
              ) : (
                option
              )}
            </QuizWordButton>
          );
        })}
      </div>

      <QuizQuestionActionRow
        skipDisabled={showingAnswer || isAiValidating}
        rerollAction={rerollAction}
        onSkip={onSkip}
        className="max-lg:-mt-1"
      />

      <div className="mt-1 min-h-10 sm:mt-2" data-quiz-next-slot>
        <Button
          className={cn(
            "w-full bg-brand hover:bg-brand-hover max-lg:hidden",
            (!showingAnswer || !showNextButton) && "invisible pointer-events-none",
          )}
          data-quiz-next-button
          disabled={!showingAnswer || !showNextButton}
          onClick={onNext}
        >
          {t("quiz.nextCard")}
        </Button>
      </div>
    </div>
  );
}

export function TrueFalseQuestion({
  item,
  showingAnswer,
  selectedAnswer,
  correctAnswerPlaybackRate = 1,
  showPrompt = true,
  promptClassName,
  onAnswer,
  onSkip,
  rerollAction,
  onNext,
  showNextButton = true,
}: {
  item: TrueFalseQuizItem;
  showingAnswer: boolean;
  selectedAnswer?: string | null;
  correctAnswerPlaybackRate?: number;
  showPrompt?: boolean;
  promptClassName?: string;
  onAnswer: (answer: string, isCorrect: boolean) => void;
  onSkip: () => void;
  rerollAction?: QuizRerollAction;
  onNext: () => void;
  showNextButton?: boolean;
}) {
  const t = useT();
  const question = item.question;
  const [character] = useState(() => getRandomQuizCharacter());
  useSpeakQuizTermAfterEntry(item.card, getCharacterVoiceProfile(character));
  const options = [
    {
      value: "true" as const,
      label: t("games.wordChallenge.correct"),
      isCorrect: question.correctAnswer === "true",
    },
    {
      value: "false" as const,
      label: t("games.wordChallenge.wrong"),
      isCorrect: question.correctAnswer === "false",
    },
  ];

  return (
    <div
      className="animate-screen-pop flex w-full flex-col items-center gap-3 rounded-lg border border-transparent bg-transparent p-0 text-center lg:gap-4 lg:p-8"
      data-quiz-question-content="true-false"
    >
      {showPrompt ? (
        <p
          className={cn(
            "text-center text-sm font-semibold text-white",
            promptClassName,
          )}
        >
          {t("games.wordChallenge.title")}
        </p>
      ) : null}

      <div className="flex w-full max-w-md flex-col items-center gap-3">
        <p className="text-sm font-semibold text-foreground-muted max-lg:hidden">
          {t("games.wordChallenge.question")}
        </p>
        <div data-quiz-true-false-meaning className="w-full">
          <QuizSpeechBubble
            character={character}
            term={item.card.term}
            language={item.card.language}
            secondaryText={`= ${question.proposedMeaning}`}
            showSpeaker={false}
            largeCharacter
            characterClassName="!h-44 !w-44 sm:!h-48 sm:!w-48"
            bubbleClassName="relative -left-4 sm:-left-6"
            className="relative top-7"
          />
        </div>
      </div>

      <div className="relative top-10 mt-7 grid w-full max-w-md grid-cols-2 gap-3 sm:gap-4">
        {options.map((option) => {
          const isSelectedOption = showingAnswer && selectedAnswer === option.value;
          const feedback = showingAnswer
            ? option.isCorrect
              ? "correct"
              : isSelectedOption
                ? "incorrect"
                : "incorrect-revealed"
            : undefined;

          return (
          <QuizWordButton
            key={`${option.value}-${feedback ?? "idle"}`}
            type="button"
            data-quiz-true-false-option={option.value}
            onPressStart={() => playQuizAnswerPressSound(option.isCorrect, correctAnswerPlaybackRate)}
            onClick={() => onAnswer(option.value, option.isCorrect)}
            disabled={showingAnswer}
            wordType={showingAnswer ? "inactive" : option.isCorrect ? "correct" : "incorrect"}
            feedback={feedback}
            className={cn(
              "aspect-square min-h-0 items-center justify-center px-3 py-4 text-2xl font-semibold sm:text-3xl lg:text-4xl",
            )}
          >
            {option.label}
          </QuizWordButton>
          );
        })}
      </div>

      <QuizQuestionActionRow
        skipDisabled={showingAnswer}
        rerollAction={rerollAction}
        onSkip={onSkip}
      />

      <div className="mt-1 flex min-h-10 w-full items-start justify-center sm:mt-2" data-quiz-next-slot>
        {showingAnswer ? (
          <div className="hidden w-full space-y-3 lg:block lg:mt-2">
            <div className="flex items-center justify-center gap-3">
              {question.correctAnswer === "true" ? (
                <CheckCircle2 className="size-5 text-emerald-600" aria-hidden="true" />
              ) : (
                <XCircle className="size-5 text-rose-600" aria-hidden="true" />
              )}
              <p className="font-semibold text-foreground">
                {t("quiz.correctAnswerWithValue", {
                  answer: question.actualMeaning,
                })}
              </p>
            </div>
            <Button
              className={cn(
                "w-full bg-brand hover:bg-brand-hover",
                !showNextButton && "invisible pointer-events-none",
              )}
              data-quiz-next-button
              onClick={onNext}
              disabled={!showNextButton}
            >
              {t("quiz.nextCard")}
            </Button>
          </div>
        ) : (
          <Button
            className="invisible hidden w-full pointer-events-none bg-brand hover:bg-brand-hover lg:block"
            data-quiz-next-button
            disabled
          >
            {t("quiz.nextCard")}
          </Button>
        )}
      </div>
    </div>
  );
}

export function TextQuestion({
  item,
  textAnswer,
  textResult,
  showingAnswer,
  isAiValidating,
  onChange,
  onSubmitText,
  onSkip,
  rerollAction,
  onNext,
  mascotAnimation,
  showNextButton = true,
  isFirstQuestion = false,
}: {
  item: TextQuizItem;
  textAnswer: string;
  textResult: "idle" | "correct" | "incorrect";
  showingAnswer: boolean;
  isAiValidating: boolean;
  onChange: (value: string) => void;
  onSubmitText: (answer: string) => Promise<void>;
  onSkip: () => void;
  rerollAction?: QuizRerollAction;
  onNext: () => void;
  mascotAnimation?: QuizFeedbackMascotAnimation | null;
  showNextButton?: boolean;
  isFirstQuestion?: boolean;
}) {
  const { locale } = useLocale();
  const t = useT();
  const question = item.question;
  const promptTerm = getQuizPromptTerm(getCardTranslation(item.card, locale));
  const promptContainerRef = useRef<HTMLDivElement>(null);
  const promptHeadingRef = useRef<HTMLHeadingElement>(null);
  const [character] = useState(() => getRandomQuizCharacter());
  const [fallbackMascotAnimation] = useState(() =>
    pickQuizFeedbackMascotAnimation(
      false,
      0,
      [0.2, 0.6, 0.99][Math.floor(Math.random() * 3)]!,
    ),
  );
  const activeMascotAnimation = mascotAnimation ?? fallbackMascotAnimation;
  const speechBubbleAnimationOffset =
    activeMascotAnimation?.id === "animation-4"
      ? "!-translate-y-[20px]"
      : activeMascotAnimation?.id === "animation-2"
        ? "!-translate-y-[30px]"
        : mascotAnimation?.id === "animation-5"
          ? "!translate-y-[15px]"
          : "!translate-y-0";
  const [mascotReady, setMascotReady] = useState(!activeMascotAnimation);
  const checkDisabled = textAnswer.trim().length === 0 || isAiValidating || showingAnswer;
  const cardLanguageName = getLanguageDisplayName(item.card.language, locale);
  useLayoutEffect(() => {
    const container = promptContainerRef.current;
    const heading = promptHeadingRef.current;
    if (!container || !heading) return;

    let previousWidth = -1;
    let isActive = true;

    const fitPromptTerm = (force = false) => {
      const availableWidth = container.clientWidth;
      if (availableWidth <= 0 || (!force && availableWidth === previousWidth)) return;
      previousWidth = availableWidth;

      heading.style.fontSize = "";
      const baseFontSize = Number.parseFloat(window.getComputedStyle(heading).fontSize);
      if (!Number.isFinite(baseFontSize) || baseFontSize <= 0) return;

      heading.style.fontSize = `${baseFontSize}px`;
      const fittedFontSize = getSingleLineFitFontSize(
        baseFontSize,
        heading.scrollWidth,
        availableWidth,
      );
      heading.style.fontSize = `${fittedFontSize}px`;
    };

    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => fitPromptTerm());
    const handleResize = () => fitPromptTerm(true);
    const handleFontsLoaded = () => fitPromptTerm(true);
    resizeObserver?.observe(container);
    window.addEventListener("resize", handleResize);

    const fonts = document.fonts;
    fonts?.addEventListener("loadingdone", handleFontsLoaded);
    void fonts?.ready.then(() => {
      if (isActive) fitPromptTerm(true);
    });
    fitPromptTerm(true);

    return () => {
      isActive = false;
      resizeObserver?.disconnect();
      window.removeEventListener("resize", handleResize);
      fonts?.removeEventListener("loadingdone", handleFontsLoaded);
    };
  }, [promptTerm]);

  useEffect(() => {
    setMascotReady(!activeMascotAnimation);
    if (activeMascotAnimation) {
      void preloadQuizFeedbackMascotAnimation(activeMascotAnimation).catch(() => undefined);
    }
  }, [activeMascotAnimation]);
  const handleMascotReady = useCallback(() => setMascotReady(true), []);
  const handleMascotError = useCallback(() => setMascotReady(false), []);
  async function handleSubmit() {
    if (showingAnswer || isAiValidating) return;
    await onSubmitText(textAnswer);
  }

  return (
      <div
        className="animate-screen-pop flex min-h-full flex-1 w-full flex-col gap-3 rounded-lg border border-transparent bg-transparent p-0 max-lg:pb-24 lg:gap-4 lg:p-8"
        data-quiz-question-content="text"
        data-quiz-text-question
      >
        <div className="relative -top-20 flex w-full min-w-0 flex-col items-center gap-2">
          <div ref={promptContainerRef} className="flex w-full min-w-0 items-center justify-center">
            <h2
              ref={promptHeadingRef}
              className="block w-full min-w-0 whitespace-nowrap text-center font-display text-5xl font-semibold leading-none text-white sm:text-6xl lg:text-8xl"
              data-quiz-text-prompt-term
            >
              {promptTerm}
            </h2>
          </div>
        </div>

        <div className="relative -top-16">
          <input
            type="text"
            value={textAnswer}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !showingAnswer && !isAiValidating) {
                handleSubmit();
              }
            }}
            disabled={showingAnswer || isAiValidating}
            placeholder={t("quiz.learningQuizPlaceholder", { language: cardLanguageName })}
            className={cn(
              "h-14 min-h-14 w-full rounded-2xl border-[3px] border-[#AAAAAA] bg-background px-4 text-sm font-semibold text-foreground outline-none placeholder:text-foreground-muted focus:border-[#AAAAAA]",
            )}
          />

          <div
            className="mt-6 flex w-full flex-col gap-2"
            data-quiz-question-actions
            data-quiz-reroll-action
          >
            <div
              className={cn(
                "quiz-action-depth quiz-action-depth--check w-full",
                checkDisabled && "quiz-action-depth--locked",
              )}
            >
              <Button
                className="quiz-action-scale w-full disabled:opacity-100"
                onClick={handleSubmit}
                disabled={checkDisabled}
              >
                {isAiValidating ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                    <SuperWaterText>{t("quiz.aiValidating")}</SuperWaterText>
                  </>
                ) : (
                  t("quiz.submitAnswer")
                )}
              </Button>
            </div>
          </div>

          {showingAnswer ? (
            <div className="mt-2 space-y-3 max-lg:hidden lg:mt-4">
              <div className="flex items-center gap-3">
                {textResult === "correct" ? (
                  <CheckCircle2
                    className="size-5 text-emerald-600"
                    aria-hidden="true"
                  />
                ) : (
                  <XCircle
                    className="size-5 text-rose-600"
                    aria-hidden="true"
                  />
                )}
                <p className="font-semibold text-foreground">
                  {textResult === "correct"
                    ? t("quiz.correctAnswer")
                    : t("quiz.correctAnswerWithValue", {
                        answer: question.correctAnswer,
                      })}
                </p>
              </div>
              <Button
                className={cn(
                  "w-full bg-brand hover:bg-brand-hover",
                  !showNextButton && "invisible pointer-events-none",
                )}
                onClick={onNext}
                disabled={!showNextButton}
              >
                {t("quiz.nextCard")}
              </Button>
            </div>
          ) : null}
        </div>

        <QuizMobileActionPortal withinTransition mobileOnly>
          <div className="relative isolate mt-auto w-full" data-quiz-text-speech>
            <QuizSpeechBubble
              character={character}
              term={t("quiz.learningQuizPrompt", { language: cardLanguageName })}
              language={item.card.language}
              showSpeaker={false}
              showCharacter={false}
              arrowPosition="bottom"
              className={cn(
                "text-question-speech-row !items-stretch !mt-0 !max-w-md !flex-col relative z-10 -top-[20px] border-b-0 !px-0 transition-opacity duration-150",
                mascotReady ? "opacity-100" : "pointer-events-none opacity-0",
                speechBubbleAnimationOffset,
              )}
              bubbleClassName="text-question-speech-bubble-enter w-full px-3 py-2 sm:px-4 sm:py-3"
            />
            <div className={cn(
              "relative z-0 -top-[35px] flex h-44 w-full items-end justify-center overflow-visible",
              mascotAnimation?.id === "animation-2" && "scale-[0.9]",
            )}>
              <QuizFeedbackMascotAnimationView
                animation={activeMascotAnimation!}
                onReady={handleMascotReady}
                onError={handleMascotError}
              />
            </div>
            <div className="relative z-10 -top-[35px] h-px w-full bg-[#AAAAAA]" aria-hidden="true" />
          </div>
        </QuizMobileActionPortal>

          <div
            className="mt-2 flex w-full flex-col gap-2"
            data-quiz-question-actions
            data-quiz-reroll-action
          >
            <QuizMobileActionPortal withinTransition>
              <div
                className="flex w-full gap-2"
                data-quiz-bottom-actions
              >
                <QuizSkipButton
                  className="min-w-0 flex-[0.8]"
                  disabled={isAiValidating || showingAnswer}
                  onClick={onSkip}
                />
                {rerollAction ? (
                  <QuizRerollButton
                    action={rerollAction}
                    className="flex-[1.2]"
                  />
                ) : null}
              </div>
            </QuizMobileActionPortal>
          </div>
      </div>
  );
}

export function MobileQuizFeedback({
  isOpen,
  isCorrect,
  correctAnswer,
  onNext,
  showNextButton = true,
}: {
  isOpen: boolean;
  isCorrect: boolean;
  correctAnswer?: string;
  onNext: () => void;
  showNextButton?: boolean;
}) {
  const { locale } = useLocale();
  const t = useT();
  const [snapshot, setSnapshot] = useState<{
    isCorrect: boolean;
    correctAnswer: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSnapshot({ isCorrect, correctAnswer: correctAnswer ?? "" });
    }
  }, [isOpen, isCorrect, correctAnswer]);

  const display = snapshot ?? { isCorrect, correctAnswer: correctAnswer ?? "" };

  const feedbackText = display.isCorrect
    ? t("quiz.congratulations")
    : t("quiz.wrongAnswer");
  const correctAnswerLabel = t("quiz.correctAnswerWithValue", { answer: "" }).trim();
  const feedbackButtonDisabled = isCorrect && !showNextButton;
  const feedbackButtonVisible = isOpen && !feedbackButtonDisabled;

  return (
    <>
      <div
        className={cn(
          "pointer-events-none fixed inset-0 z-[200] flex flex-col justify-end transition-opacity duration-300 max-lg:flex lg:hidden",
          isOpen ? "opacity-100" : "opacity-0",
        )}
        style={{ zIndex: 200 }}
        aria-hidden={!isOpen}
        inert={!isOpen || undefined}
        data-quiz-mobile-feedback
      >
        <div
          className={cn(
            "pointer-events-auto relative flex w-full items-center justify-between gap-4 rounded-t-2xl p-5 shadow-lg transition-transform duration-300",
          display.isCorrect ? "min-h-24" : "min-h-32",
          display.isCorrect ? "bg-emerald-500" : "bg-rose-500",
            isOpen ? "translate-y-0" : "translate-y-full",
          canUseSuperWater(locale) && "font-super-water",
          )}
        >
          <div
            className={cn(
              "relative z-10 flex min-w-0 gap-3",
              display.isCorrect || !display.correctAnswer ? "items-center" : "items-start",
            )}
          >
            <QuizFeedbackStatusIcon isCorrect={display.isCorrect} />
            <div className="min-w-0">
              <p className={cn(
                "font-bold text-white",
                display.isCorrect ? "text-base" : "text-xl",
              )}>
                {formatSuperWaterText(locale, feedbackText)}
              </p>
              {!display.isCorrect && display.correctAnswer ? (
                <div className="mt-2 flex flex-col text-base leading-tight text-white/95">
                  <span className="font-semibold">
                    {formatSuperWaterText(locale, correctAnswerLabel)}
                  </span>
                  <span className="mt-0 break-words text-2xl font-bold leading-tight sm:text-3xl">
                    {` ${formatSuperWaterText(locale, display.correctAnswer)}`}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
          <Button
            className={cn(
              "relative z-10 shrink-0 touch-manipulation rounded-full bg-white px-5 text-base font-bold transition-none hover:bg-white/90",
              display.isCorrect ? "text-emerald-600" : "text-rose-600",
              !feedbackButtonVisible && "invisible pointer-events-none",
            )}
            onClick={onNext}
            data-quiz-mobile-feedback-next
            disabled={feedbackButtonDisabled}
          >
            {formatSuperWaterText(locale, t("quiz.feedbackContinue"))}
          </Button>
        </div>
      </div>
    </>
  );
}

function QuizFeedbackStatusIcon({ isCorrect }: { isCorrect: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white",
        isCorrect ? "text-emerald-600" : "text-rose-600",
      )}
      data-quiz-feedback-status-icon
      aria-hidden="true"
    >
      {isCorrect ? (
        <Check className="size-6 stroke-[3.5]" />
      ) : (
        <X className="size-6 stroke-[3.5]" />
      )}
    </span>
  );
}

const LEARNED_CARD_ROTATION_DURATION_MS = 1000;
const LEARNED_CARD_ROTATION_FAST_FORWARD_RATE = 2;
const LEARNED_CARD_ROTATION_FALLBACK_MS = LEARNED_CARD_ROTATION_DURATION_MS + 250;
const LEARNED_CARD_FAST_FORWARD_SCATTER_FALLBACK_MS = 1800;

function accelerateLearnedCardRotation(card: HTMLElement | null, onComplete: () => void) {
  const flipElement = card?.querySelector<HTMLElement>(".animate-quiz-card-continuous-two-turn");
  if (!flipElement) {
    onComplete();
    return () => {};
  }

  let completed = false;
  let fallbackTimer: number | null = null;
  let handleAnimationEnd: ((event: AnimationEvent) => void) | null = null;
  const cleanup = () => {
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (handleAnimationEnd) {
      flipElement.removeEventListener("animationend", handleAnimationEnd);
      handleAnimationEnd = null;
    }
  };
  const finish = () => {
    if (completed) return;
    completed = true;
    cleanup();
    onComplete();
  };

  let rotationAnimation: Animation | undefined;
  let cardMotionAnimation: Animation | undefined;
  try {
    rotationAnimation = flipElement.getAnimations().find((animation) => animation.playState !== "idle");
  } catch {
    // Older embedded browsers can still signal the CSS animation end event.
  }
  try {
    cardMotionAnimation = card?.getAnimations().find((animation) => animation.playState === "running");
  } catch {
    // The flip's animation event below remains the completion fallback.
  }

  if (rotationAnimation?.playState === "finished") {
    finish();
    return cleanup;
  }

  // Some embedded browsers never settle Animation.finished or omit animationend.
  // Keep the card flow recoverable while preferring the real completion signal.
  fallbackTimer = window.setTimeout(finish, LEARNED_CARD_ROTATION_FALLBACK_MS);

  if (rotationAnimation) {
    void rotationAnimation.finished.then(finish, () => undefined);
    for (const animation of new Set([rotationAnimation, cardMotionAnimation])) {
      if (!animation || animation.playState !== "running") continue;
      try {
        if (typeof animation.updatePlaybackRate === "function") {
          animation.updatePlaybackRate(LEARNED_CARD_ROTATION_FAST_FORWARD_RATE);
        } else {
          animation.playbackRate = LEARNED_CARD_ROTATION_FAST_FORWARD_RATE;
        }
      } catch {
        // The animation's completion signal still advances the quiz flow.
      }
    }
    return cleanup;
  }

  handleAnimationEnd = (event: AnimationEvent) => {
    if (
      event.target !== flipElement ||
      event.animationName !== "quiz-card-continuous-two-turn"
    ) return;
    finish();
  };
  flipElement.addEventListener("animationend", handleAnimationEnd);
  return cleanup;
}

export function CelebrationView({
  card,
  basePoints,
  enterWithCss = false,
  onContinue,
}: {
  card: VocabularyCard;
  basePoints: number;
  enterWithCss?: boolean;
  onContinue: () => void;
}) {
  const t = useT();
  const { locale } = useLocale();
  const { refreshStats } = useProgressStats();
  const [displayPoints, setDisplayPoints] = useState(basePoints);
  const [scorePulse, setScorePulse] = useState(0);
  const [rewardStarted, setRewardStarted] = useState(false);
  const [scatterFastForwardSignal, setScatterFastForwardSignal] = useState(0);
  const onContinueRef = useRef(onContinue);
  const rewardStartedRef = useRef(false);
  const scatterFastForwardedRef = useRef(false);
  const continuationStartedRef = useRef(false);
  const fastForwardRotationCompleteRef = useRef(false);
  const fastForwardRewardCompleteRef = useRef(false);
  const fastForwardSafetyTimerRef = useRef<number | null>(null);
  const rotationCleanupRef = useRef<(() => void) | null>(null);
  const latestAwardedTotalRef = useRef(0);
  const lastFastForwardTapAtRef = useRef(0);
  const scoreRef = useRef<HTMLSpanElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const gainedPoints = getPointsForTier(card.tier);
  const continueOnce = useCallback(() => {
    if (continuationStartedRef.current) return;
    continuationStartedRef.current = true;
    if (fastForwardSafetyTimerRef.current !== null) {
      window.clearTimeout(fastForwardSafetyTimerRef.current);
      fastForwardSafetyTimerRef.current = null;
    }
    rotationCleanupRef.current?.();
    rotationCleanupRef.current = null;
    void refreshStats();
    onContinueRef.current();
  }, [refreshStats]);
  const tryCompleteFastForward = useCallback(() => {
    if (
      scatterFastForwardedRef.current &&
      fastForwardRotationCompleteRef.current &&
      fastForwardRewardCompleteRef.current
    ) {
      continueOnce();
    }
  }, [continueOnce]);
  const rewardAnimationGate = useRewardAnimationGate({
    onPointsComplete: () => {
      if (!scatterFastForwardedRef.current) {
        continueOnce();
        return;
      }

      fastForwardRewardCompleteRef.current = true;
      tryCompleteFastForward();
    },
  });
  const ensureFastForwardScoreVisible = useCallback(() => {
    if (
      !scatterFastForwardedRef.current ||
      continuationStartedRef.current ||
      latestAwardedTotalRef.current >= gainedPoints
    ) {
      return;
    }

    latestAwardedTotalRef.current = gainedPoints;
    rewardAnimationGate.notePointsArrival();
    setDisplayPoints(basePoints + gainedPoints);
    setScorePulse((current) => current + 1);
  }, [basePoints, gainedPoints, rewardAnimationGate]);

  useEffect(() => {
    onContinueRef.current = onContinue;
  }, [onContinue]);

  useEffect(() => () => {
    if (fastForwardSafetyTimerRef.current !== null) {
      window.clearTimeout(fastForwardSafetyTimerRef.current);
      fastForwardSafetyTimerRef.current = null;
    }
    rotationCleanupRef.current?.();
    rotationCleanupRef.current = null;
  }, []);

  useEffect(() => {
    const idleVibrationTimer = window.setTimeout(() => vibrate("tap"), 720);
    return () => window.clearTimeout(idleVibrationTimer);
  }, []);

  function handleStartReward() {
    if (rewardStartedRef.current) return;

    rewardStartedRef.current = true;
    rewardAnimationGate.reset(false);
    latestAwardedTotalRef.current = 0;
    setRewardStarted(true);
    vibrate("firm-tap");
    playSoundEffect("confetti");
  }

  function handleRewardSurfaceTap() {
    if (!rewardStartedRef.current) {
      handleStartReward();
      return;
    }

    if (!isQuizAnimationFastForwardDoubleTap(lastFastForwardTapAtRef)) return;

    if (!scatterFastForwardedRef.current) {
      scatterFastForwardedRef.current = true;
      fastForwardRotationCompleteRef.current = false;
      fastForwardRewardCompleteRef.current = false;
      setScatterFastForwardSignal((current) => current + 1);
      fastForwardSafetyTimerRef.current = window.setTimeout(() => {
        fastForwardSafetyTimerRef.current = null;
        if (continuationStartedRef.current) return;

        // If an embedded WebView drops a scatter callback, still award the full
        // points and let the HUD finish its pulse before the quiz can advance.
        fastForwardRotationCompleteRef.current = true;
        ensureFastForwardScoreVisible();
        rewardAnimationGate.markPointsScatterComplete();
        tryCompleteFastForward();
      }, LEARNED_CARD_FAST_FORWARD_SCATTER_FALLBACK_MS);
      rotationCleanupRef.current = accelerateLearnedCardRotation(cardRef.current, () => {
        rotationCleanupRef.current = null;
        fastForwardRotationCompleteRef.current = true;
        tryCompleteFastForward();
      });
      vibrate("quiz-animation-fast-forward");
    }
  }

  return (
    <div
      className={cn(
        enterWithCss && "quiz-flow-enter-right",
        "absolute inset-0 z-40 overflow-hidden bg-background px-4 py-6 text-center sm:px-6 sm:py-8",
        rewardStarted && "animate-quiz-tier-background-flash",
      )}
      style={{ "--quiz-tier-flash-color": TIER_RAY_COLOR_VARIABLES[card.tier] } as CSSProperties}
      data-quiz-celebration
      data-quiz-celebration-stage="score-flight"
      data-quiz-celebration-fast-forwarded={scatterFastForwardSignal > 0}
      role="button"
      tabIndex={0}
      aria-label={t("quiz.tapToContinue")}
      data-tap-vibration="firm"
      data-no-tap-vibrate
      onClick={handleRewardSurfaceTap}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          handleRewardSurfaceTap();
        }
      }}
    >
      <div className="relative h-full w-full">
        <div className="relative z-10 h-full w-full">
        <div
          className={cn(
            "quiz-learned-reward-hud absolute inset-x-0 top-3 z-10 flex flex-col items-center justify-center gap-1 sm:top-4",
            rewardStarted && "quiz-learned-reward-hud--visible",
          )}
          data-quiz-celebration-score-group
        >
            <MainPointsDisplay
              targetRef={scoreRef}
              pulse={scorePulse}
              data-quiz-celebration-score
              valueClassName={cn("text-lg font-bold", canUseSuperWater(locale) && "font-super-water")}
              value={formatSuperWaterText(locale, formatNumber(locale, displayPoints))}
            />
            <RewardGemHud animate />
        </div>

        <div className="absolute inset-0 flex items-center justify-center px-4 sm:px-6">
          <div
            ref={cardRef}
            className={cn(
              "relative w-[min(260px,68vw)] max-w-full sm:w-[min(292px,76vw)]",
              !rewardStarted && "animate-quiz-card-idle-attention",
              rewardStarted && "animate-quiz-learned-card-reward",
            )}
            style={
              rewardStarted
                ? { animationDuration: `${LEARNED_CARD_ROTATION_DURATION_MS}ms` }
                : undefined
            }
            data-quiz-celebration-card
          >
            <QuizTierRayField tier={card.tier} fading={rewardStarted} />
            <VocabularyCardView
              card={card}
              owned
              initialFace="front"
              face="front"
              flippable={false}
              footerProgressCount={TIER_REQUIREMENTS[card.tier]}
              continuousFlip={rewardStarted}
              className="relative z-10 h-auto w-full min-h-0 max-sm:aspect-[3/4] max-sm:min-h-0"
            />
          </div>
        </div>
        </div>
      </div>
      {rewardStarted ? (
        <RewardScatter
          fastForwardSignal={scatterFastForwardSignal}
          points={{ amount: gainedPoints, source: cardRef, target: scoreRef, zIndex: 50 }}
          onPointsArrive={(awardedTotal) => {
            if (continuationStartedRef.current) return;
            const nextAwardedTotal = Math.max(latestAwardedTotalRef.current, awardedTotal);
            if (nextAwardedTotal <= latestAwardedTotalRef.current) return;
            latestAwardedTotalRef.current = nextAwardedTotal;
            rewardAnimationGate.notePointsArrival();
            setDisplayPoints(basePoints + nextAwardedTotal);
            setScorePulse((current) => current + 1);
          }}
          onPointsComplete={() => {
            if (continuationStartedRef.current) return;
            ensureFastForwardScoreVisible();
            rewardAnimationGate.markPointsScatterComplete();
          }}
        />
      ) : null}
    </div>
  );
}

function useIsMounted() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

const QUIZ_ANIMATION_SCOPE_SELECTOR = [
  "[data-quiz-result-message-view]",
  "[data-quiz-result-main-layer]",
  "[data-quiz-result-view]",
  "[data-quiz-chest-reward-layer]",
  "[data-quiz-chest-reward-gate]",
  "[data-quiz-mission-rewards]",
  "[data-quiz-deck-card-addition]",
  "[data-quiz-leaderboard-progress]",
  "[data-quiz-continuation-motivation]",
  "[data-chest-celebration-view]",
  "[data-chest-opening-view]",
  ".rank-up-menu",
].join(", ");
const QUIZ_END_TRIPLE_TAP_SCREEN_SELECTOR = "[data-quiz-end-triple-tap-screen]";

function QuizViewportOverlay({
  children,
  className,
  overlay,
  learnPagePhase,
}: {
  children: ReactNode;
  className: string;
  overlay: "result" | "chest";
  learnPagePhase?: "result";
}) {
  const mounted = useIsMounted();

  if (!mounted) {
    return null;
  }

  return createPortal(
    <QuizAnimationFastForwardProvider>
      <QuizViewportOverlaySurface
        overlay={overlay}
        learnPagePhase={learnPagePhase}
        className={className}
      >
        {children}
      </QuizViewportOverlaySurface>
    </QuizAnimationFastForwardProvider>,
    document.body,
  );
}

function QuizViewportOverlaySurface({
  children,
  className,
  overlay,
  learnPagePhase,
}: {
  children: ReactNode;
  className: string;
  overlay: "result" | "chest";
  learnPagePhase?: "result";
}) {
  const fastForward = useQuizAnimationFastForwardRequest();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastFastForwardTapAtRef = useRef(0);
  const tripleTapStateRef = useRef(createQuizEndTripleTapState());
  const activatingContinueRef = useRef(false);

  const handleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0) {
      lastFastForwardTapAtRef.current = 0;
      return;
    }
    if (activatingContinueRef.current) return;
    const target = event.target;
    if (!(target instanceof Element)) return;

    const screen = target.closest<HTMLElement>(QUIZ_END_TRIPLE_TAP_SCREEN_SELECTOR);
    if (screen?.matches(".rank-up-menu")) {
      resetQuizEndTripleTapState(tripleTapStateRef.current);
    } else if (screen && event.detail > 0) {
      const didContinue = activateQuizEndPrimaryActionOnTripleTap(
        tripleTapStateRef.current,
        screen,
        performance.now(),
        (button) => {
          activatingContinueRef.current = true;
          try {
            button.click();
          } finally {
            activatingContinueRef.current = false;
          }
        },
      );
      if (didContinue) {
        lastFastForwardTapAtRef.current = 0;
        return;
      }
    } else {
      resetQuizEndTripleTapState(tripleTapStateRef.current);
    }

    if (target.closest(
      "button, a, input, select, textarea, [role='button'], [contenteditable='true'], [data-no-quiz-fast-forward]",
    )) {
      // Do not let a tap on a control combine with a later background tap.
      lastFastForwardTapAtRef.current = 0;
      return;
    }

    const root = rootRef.current;
    if (!root) return;
    if (!isQuizAnimationFastForwardDoubleTap(lastFastForwardTapAtRef)) return;
    if (root.querySelector('[data-quiz-medal-fast-forward-guard="true"]')) return;

    const scopedRoot = target.closest<HTMLElement>(QUIZ_ANIMATION_SCOPE_SELECTOR) ?? root;
    let didFastForward = finishCurrentWebAnimations(root, false) > 0;
    const resultSummaryBox = root.querySelector<HTMLElement>("[data-result-summary-box]");
    const delayedSummaryGroup = resultSummaryBox
      ? Array.from(resultSummaryBox.querySelectorAll<HTMLElement>("[data-result-stats], [data-result-summary-cards]")).find((group) =>
          group.dataset.resultFastForwardStarted !== "true" &&
          [
            ...(group.matches(".result-stagger-enter") ? [group] : []),
            ...group.querySelectorAll<HTMLElement>(".result-stagger-enter"),
          ].some((element) =>
            typeof element.getAnimations === "function" && element.getAnimations().some((animation) =>
              animation.playState === "running" &&
              animation.effect?.getComputedTiming().progress === null,
            ),
          ),
        )
      : null;
    if (delayedSummaryGroup) {
      delayedSummaryGroup.dataset.resultFastForwardStarted = "true";
      didFastForward = true;
    }
    for (let ancestor = scopedRoot.parentElement; ancestor && ancestor !== root; ancestor = ancestor.parentElement) {
      if (ancestor.matches(QUIZ_ANIMATION_SCOPE_SELECTOR)) {
        didFastForward = finishCurrentWebAnimations(ancestor, false) > 0 || didFastForward;
      }
    }
    if (fastForward?.(scopedRoot)) return;
    didFastForward = finishCurrentWebAnimations(scopedRoot) > 0 || didFastForward;
    if (didFastForward) vibrate("quiz-animation-fast-forward");
  };

  return (
    <div
      ref={rootRef}
      data-quiz-overlay={overlay}
      data-tap-vibration="firm"
      data-learn-quiz-page={learnPagePhase}
      data-quiz-animation-fast-forward-surface
      className={className}
      onClick={handleClick}
    >
      {children}
    </div>
  );
}

type ResultFlowViewProps = {
  mode: PracticeMode;
  presentationMode?: QuizPresentationMode;
  selectedLanguage: LanguageCode | null;
  deckAdditionCandidateCards?: VocabularyCard[];
  results: QuizResult;
  earnedPoints?: number;
  selectedCount: number | null;
  ownedCardCount?: number;
  quizSessionId?: string | null;
  quizDurationSeconds?: number;
  chestOpened: boolean;
  streakRewardStreak?: number;
  streakRewardPoints?: number;
  locked?: boolean;
  showResultMessage?: boolean;
  showChestRewardGate?: boolean;
  chestTier?: ChestTierDefinition | null;
  chestTotalPoints?: number;
  currentTotalPoints?: number;
  quizFlowTest?: boolean;
  leaderboardPayload?: LeaderboardPayload | null;
  leaderboardLoading?: boolean;
  leaderboardRefreshing?: boolean;
  leaderboardPositionBeforeQuiz?: number | null;
  leaderboardPointsBeforeQuiz?: number | null;
  performanceRewardTest?: boolean;
  onChestRewardReady?: () => Promise<ChestRewardOutcome | null>;
  learnedCards?: readonly VocabularyCard[];
  advancedCards?: readonly VocabularyCard[];
  advancedCardProgress?: Readonly<Record<string, number>>;
  remainingActiveCards?: number;
  nearLearnedCards?: number;
  nearLevelUpCards?: number;
  rankProgressPercent?: number;
  pointsToNextRank?: number;
  currentRankIcon?: RankIconId;
  nextRankIcon?: RankIconId | null;
  gainedGems?: number;
  onResultInventoryRefresh?: () => void;
  onResultMessageComplete?: () => void;
  onRewardError?: () => void;
  onRewardPersisted?: (pointsBeforeAward: number) => Promise<QuizPerformanceRankUp | null>;
  onRewardRankUp?: (rank: RankDefinition) => void;
  onContinue?: () => void;
  onRestart: () => void;
  onRestartToModeSelection?: () => void;
  onExit: () => void;
};

export function ResultFlowView({
  selectedLanguage,
  deckAdditionCandidateCards = [],
  presentationMode = "classic",
  ownedCardCount = 0,
  showResultMessage = false,
  showChestRewardGate = false,
  chestTier = null,
  chestTotalPoints = 0,
  currentTotalPoints = chestTotalPoints,
  onChestRewardReady,
  learnedCards = [],
  advancedCards = [],
  advancedCardProgress,
  remainingActiveCards = 0,
  nearLearnedCards = 0,
  nearLevelUpCards = 0,
  rankProgressPercent = 0,
  pointsToNextRank = 0,
  currentRankIcon = "trophy",
  nextRankIcon = "medal",
  gainedGems = 0,
  quizFlowTest = false,
  leaderboardPayload = null,
  leaderboardLoading = false,
  leaderboardRefreshing = false,
  leaderboardPositionBeforeQuiz = null,
  leaderboardPointsBeforeQuiz = null,
  performanceRewardTest = false,
  earnedPoints = 0,
  onResultInventoryRefresh,
  onResultMessageComplete,
  ...resultProps
}: ResultFlowViewProps) {
  const t = useT();
  const { locale } = useLocale();
  const [testLeaderboardScenario] = useState(() => (
    quizFlowTest ? createQuizFlowTestLeaderboardScenario() : null
  ));
  const resultLeaderboardPayload = quizFlowTest
    ? testLeaderboardScenario?.payload ?? null
    : leaderboardPayload;
  const resultLeaderboardLoading = quizFlowTest ? false : leaderboardLoading;
  const resultLeaderboardRefreshing = quizFlowTest ? false : leaderboardRefreshing;
  const resultLeaderboardBeforePosition = quizFlowTest
    ? testLeaderboardScenario?.beforePosition ?? null
    : leaderboardPositionBeforeQuiz;
  const resultLeaderboardPreviousViewerPoints = quizFlowTest
    ? testLeaderboardScenario?.previousViewerPoints ?? null
    : leaderboardPointsBeforeQuiz;
  const resultActionPressIndexRef = useRef(0);
  const resultViewContinueConsumedRef = useRef(false);
  const resultFlowCompletedRef = useRef(false);
  const playReviewRequestedRef = useRef(false);
  const missionAvailabilityStartedRef = useRef(false);
  const missionAvailabilityHandledRef = useRef(false);
  const playResultActionPress = useCallback(() => {
    const pressIndex = resultActionPressIndexRef.current;
    resultActionPressIndexRef.current = (pressIndex + 1) % 3;
    playSoundEffect("result-action-press", {
      playbackRate: 0.9 + pressIndex * 0.1,
    });
  }, []);

  useEffect(() => {
    resultActionPressIndexRef.current = 0;
    resultViewContinueConsumedRef.current = false;
    resultFlowCompletedRef.current = false;
    playReviewRequestedRef.current = false;
    missionAvailabilityStartedRef.current = false;
    missionAvailabilityHandledRef.current = false;
  }, [resultProps.quizSessionId]);

  const shouldShowResultMessage = showResultMessage && resultProps.results.correct.length > 0;
  const [messageStageVisible, setMessageStageVisible] = useState(shouldShowResultMessage);
  const [resultStageVisible, setResultStageVisible] = useState(!shouldShowResultMessage);
  const [chestGateVisible, setChestGateVisible] = useState(false);
  const [deckCardAdditionVisible, setDeckCardAdditionVisible] = useState(false);
  const [leaderboardProgressVisible, setLeaderboardProgressVisible] = useState(false);
  const [continuationMotivationVisible, setContinuationMotivationVisible] = useState(false);
  const [motivationEntering, setMotivationEntering] = useState(false);
  const [missionAvailabilityChecking, setMissionAvailabilityChecking] = useState(false);
  const [missionRewardsVisible, setMissionRewardsVisible] = useState(false);
  const [deckAdditionSchedule, setDeckAdditionSchedule] = useState<{
    sessionId: string;
    scheduled: boolean;
  } | null>(null);
  const deckAdditionScheduleSessionRef = useRef<string | null>(null);
  const canShowDeckCardAddition =
    resultProps.mode === "active" &&
    ownedCardCount <= 35 &&
    deckAdditionSchedule?.sessionId === resultProps.quizSessionId &&
    deckAdditionSchedule?.scheduled === true;

  useEffect(() => {
    const sessionId = resultProps.quizSessionId;
    if (
      resultProps.mode !== "active" ||
      !sessionId ||
      deckAdditionScheduleSessionRef.current === sessionId
    ) return;

    deckAdditionScheduleSessionRef.current = sessionId;
    let scheduled = false;
    try {
      scheduled = isQuizDeckAdditionScheduled(sessionId, window.sessionStorage);
    } catch {
      // Storage restrictions must never interrupt the result flow.
    }
    setDeckAdditionSchedule({
      sessionId,
      scheduled,
    });
  }, [resultProps.mode, resultProps.quizSessionId]);

  useEffect(() => {
    // Result state can be decided asynchronously while the result flow is
    // already mounted (for example after streak/rank reconciliation). Make
    // sure a late request to show achievements can still open its first
    // stage instead of being lost in the initial useState snapshot.
    if (!shouldShowResultMessage || messageStageVisible) return;

    setMessageStageVisible(true);
    setResultStageVisible(false);
  }, [messageStageVisible, shouldShowResultMessage]);
  const [chestRewardGemCount, setChestRewardGemCount] = useState(gainedGems);
  const resultPerformance = getQuizPerformanceSummary(
    resultProps.mode,
    resultProps.results,
    resultProps.selectedCount,
    resultProps.chestOpened,
  );
  const missedChestRequiredAccuracy = formatNumber(locale, 70);
  const chestCardShortage = resultProps.mode === "active"
    ? getChestCardShortageCount(resultProps.selectedCount)
    : null;
  const missedChestReason = chestCardShortage !== null
    ? t("chest.missedNotEnoughCards")
    : resultProps.mode === "active"
      ? t("chest.missedReason", { required: missedChestRequiredAccuracy })
      : t("chest.missedMode");
  const missedChestProgress = chestCardShortage !== null
    ? t("chest.missedNeedMoreCards", {
        requiredCount: formatNumber(locale, QUIZ_COUNT_OPTIONS[0]),
        remainingCount: formatNumber(locale, chestCardShortage),
      })
    : t("chest.missedProgress", {
        accuracy: formatNumber(locale, resultPerformance.accuracy),
      });
  const chestWasMissed =
    showChestRewardGate && resultProps.mode === "active" && chestTier === null;
  const medalRating = quizFlowTest
    ? 5
    : resultPerformance.accuracy >= 90
      ? 5
      : resultPerformance.accuracy >= 75
        ? 4
        : resultPerformance.accuracy >= 60
          ? 3
          : resultPerformance.accuracy >= 40
            ? 2
            : 1;
  const continuationInput: QuizContinuationMotivationInput = {
    nearLearnedCount: nearLearnedCards,
    nearLevelUpCount: nearLevelUpCards,
    rankProgressPercent,
    pointsToNextRank,
    accuracy: resultPerformance.accuracy,
    incorrectCount: resultProps.results.incorrect.length,
    answeredCount:
      resultProps.results.correct.length +
      resultProps.results.incorrect.length +
      (resultProps.results.bonusCorrect ?? 0) +
      (resultProps.results.bonusIncorrect ?? 0),
    remainingActiveCards,
    gainedXp: earnedPoints,
    gainedGems: chestRewardGemCount,
    earnedMedals: medalRating,
    chestWasMissed,
    chestMissedByPercentagePoints: Math.max(0, 70 - resultPerformance.accuracy),
  };

  const handleResultContinue = () => {
    // A medal scatter can finish through both animationend and its safety
    // fallback. Only the first callback may open the next result layer; a
    // duplicate must not be treated as a second user Continue action.
    if (resultViewContinueConsumedRef.current) return;

    if (showChestRewardGate && !chestGateVisible) {
      resultViewContinueConsumedRef.current = true;
      setChestGateVisible(true);
      return;
    }

    resultViewContinueConsumedRef.current = true;
    resultFlowCompletedRef.current = true;
    resultProps.onContinue?.();
  };

  const handleChestRewardReady = useCallback(async () => {
    const outcome = await onChestRewardReady?.();
    if (outcome) {
      setChestRewardGemCount(
        outcome.rewards.reduce((total, reward) => total + reward.amount, 0),
      );
    }
    return outcome ?? null;
  }, [onChestRewardReady, setChestRewardGemCount]);

  const handleChestGateComplete = () => {
    if (missionAvailabilityStartedRef.current) return;
    missionAvailabilityStartedRef.current = true;
    setMissionAvailabilityChecking(true);
  };

  const finishDeckAdditionStage = useCallback(() => {
    onResultInventoryRefresh?.();
    setDeckCardAdditionVisible(false);

    const hasReadyLeaderboard = hasReadyQuizPointsLeaderboard(
      resultLeaderboardPayload,
      resultLeaderboardLoading || resultLeaderboardRefreshing,
      resultLeaderboardBeforePosition,
    );

    setLeaderboardProgressVisible(hasReadyLeaderboard);
    if (!hasReadyLeaderboard) {
      setMotivationEntering(true);
      setContinuationMotivationVisible(true);
    }
  }, [
    onResultInventoryRefresh,
    resultLeaderboardBeforePosition,
    resultLeaderboardLoading,
    resultLeaderboardPayload,
    resultLeaderboardRefreshing,
  ]);

  const openDeckAdditionOrContinue = useCallback(() => {
    if (canShowDeckCardAddition) {
      setDeckCardAdditionVisible(true);
      return;
    }
    finishDeckAdditionStage();
  }, [canShowDeckCardAddition, finishDeckAdditionStage]);

  const handleMissionAvailabilityResolved = useCallback((hasClaimableMissions: boolean) => {
    if (!missionAvailabilityStartedRef.current || missionAvailabilityHandledRef.current) return;
    missionAvailabilityHandledRef.current = true;
    setMissionAvailabilityChecking(false);
    setChestGateVisible(false);

    if (hasClaimableMissions) {
      setMissionRewardsVisible(true);
      return;
    }

    openDeckAdditionOrContinue();
  }, [
    openDeckAdditionOrContinue,
    setChestGateVisible,
    setMissionAvailabilityChecking,
    setMissionRewardsVisible,
  ]);

  useEffect(() => {
    if (
      !continuationMotivationVisible ||
      resultProps.mode !== "active" ||
      resultProps.results.learned.length === 0 ||
      playReviewRequestedRef.current
    ) {
      return;
    }

    playReviewRequestedRef.current = true;
    requestGooglePlayReview();
  }, [continuationMotivationVisible, resultProps.mode, resultProps.results.learned.length]);

  const handleMissionRewardsContinue = () => {
    setMissionRewardsVisible(false);
    openDeckAdditionOrContinue();
  };

  const handleDeckCardAdditionContinue = finishDeckAdditionStage;

  const handleLeaderboardProgressComplete = () => {
    setLeaderboardProgressVisible(false);
    setMotivationEntering(true);
    setContinuationMotivationVisible(true);
  };

  const handleContinuationContinue = () => {
    if (resultFlowCompletedRef.current) return;

    resultFlowCompletedRef.current = true;
    setContinuationMotivationVisible(false);
    setMotivationEntering(false);
    // The active-quiz motivation play button starts a completely fresh quiz
    // through count selection. Review mode keeps its existing replay flow.
    if (resultProps.mode === "learned") {
      resultProps.onContinue?.();
      return;
    }
    if (resultProps.onRestartToModeSelection) {
      resultProps.onRestartToModeSelection();
    } else {
      resultProps.onRestart();
    }
  };

  const handleContinuationExit = () => {
    if (resultFlowCompletedRef.current) return;

    resultFlowCompletedRef.current = true;
    // Keep the motivation screen mounted while the route transition covers
    // this page. Navigation is intentionally delayed until the cover finishes;
    // hiding this layer immediately exposes the medal stage underneath it.
    resultProps.onExit();
  };

  if (resultProps.mode === "learned") {
    return (
      <div
        className="relative h-full w-full overflow-hidden"
        inert={resultProps.locked}
        data-quiz-result-flow
        data-quiz-review-result-only
      >
        <QuizContinuationMotivationView
          input={continuationInput}
          learningLanguage={selectedLanguage}
          hasMoreCardsToLearn={remainingActiveCards > 0}
          isReviewQuiz
          currentRankIcon={currentRankIcon}
          nextRankIcon={nextRankIcon}
          enterWithTransition={motivationEntering}
          onContinue={handleContinuationContinue}
          onExit={handleContinuationExit}
        />
      </div>
    );
  }

  if (messageStageVisible) {
    return (
      <div className="relative h-full w-full overflow-hidden" data-quiz-result-flow>
        <QuizResultMessageView
          enterWithCss
          learnedCards={learnedCards}
          advancedCards={advancedCards}
          advancedCardProgress={advancedCardProgress}
          onResultActionPress={playResultActionPress}
          onComplete={() => {
            setResultStageVisible(true);
            onResultMessageComplete?.();
          }}
        />
        {resultStageVisible ? (
          <div
            className={cn(
              "quiz-flow-enter-right absolute inset-0 z-30 flex items-center justify-center overflow-hidden bg-[var(--background)]",
              deckCardAdditionVisible && "pointer-events-none",
            )}
            data-quiz-result-main-layer
          >
            <ResultView
              {...resultProps}
              presentationMode={presentationMode}
              quizFlowTest={quizFlowTest}
              earnedPoints={earnedPoints}
              currentTotalPoints={currentTotalPoints}
              performanceRewardTest={performanceRewardTest}
              onResultActionPress={playResultActionPress}
              onContinue={handleResultContinue}
              coveredByOverlay={deckCardAdditionVisible || leaderboardProgressVisible}
              showMedalHud={!chestGateVisible && !missionAvailabilityChecking && !missionRewardsVisible && !deckCardAdditionVisible && !leaderboardProgressVisible && !continuationMotivationVisible}
            />
          </div>
        ) : null}
        {resultStageVisible && chestGateVisible ? (
          <div className="absolute inset-0 z-40 overflow-hidden bg-[var(--background)]" data-quiz-chest-reward-layer>
            <QuizChestRewardGate
              tier={chestTier}
              totalPoints={chestTotalPoints}
              accuracy={resultPerformance.accuracy}
              missedReason={missedChestReason}
              missedProgress={missedChestProgress}
              onComplete={handleChestGateComplete}
              onActionPress={playResultActionPress}
              onRewardReady={onChestRewardReady ? handleChestRewardReady : undefined}
            />
          </div>
        ) : null}
        {resultStageVisible && (missionAvailabilityChecking || missionRewardsVisible) ? (
          <QuizMissionRewardsView
            visible={missionRewardsVisible}
            testMode={quizFlowTest}
            onInitialClaimableAvailabilityResolved={handleMissionAvailabilityResolved}
            onContinue={handleMissionRewardsContinue}
            onActionPress={playResultActionPress}
          />
        ) : null}
        {resultStageVisible && deckCardAdditionVisible ? (
          <Suspense fallback={null}>
            <QuizDeckCardAdditionView
              key={selectedLanguage ?? "en"}
              language={selectedLanguage ?? "en"}
              candidateCards={deckAdditionCandidateCards}
              onContinue={handleDeckCardAdditionContinue}
              onActionPress={playResultActionPress}
            />
          </Suspense>
        ) : null}
        {resultStageVisible && leaderboardProgressVisible ? (
          <QuizLeaderboardProgressView
            payload={resultLeaderboardPayload}
            loading={resultLeaderboardLoading}
            beforePosition={resultLeaderboardBeforePosition}
            previousViewerPoints={resultLeaderboardPreviousViewerPoints}
            onComplete={handleLeaderboardProgressComplete}
          />
        ) : null}
        {resultStageVisible && continuationMotivationVisible ? (
          <QuizContinuationMotivationView
            input={continuationInput}
            learningLanguage={selectedLanguage}
            hasMoreCardsToLearn={remainingActiveCards > 0}
            currentRankIcon={currentRankIcon}
            nextRankIcon={nextRankIcon}
            enterWithTransition={motivationEntering}
            onContinue={handleContinuationContinue}
            onExit={handleContinuationExit}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden" data-quiz-result-flow>
      <ResultView
        {...resultProps}
        presentationMode={presentationMode}
        quizFlowTest={quizFlowTest}
        earnedPoints={earnedPoints}
        currentTotalPoints={currentTotalPoints}
        performanceRewardTest={performanceRewardTest}
        onResultActionPress={playResultActionPress}
        onContinue={handleResultContinue}
        coveredByOverlay={deckCardAdditionVisible || leaderboardProgressVisible}
        showMedalHud={!chestGateVisible && !missionAvailabilityChecking && !missionRewardsVisible && !deckCardAdditionVisible && !leaderboardProgressVisible && !continuationMotivationVisible}
      />
      {chestGateVisible ? (
        <div className="absolute inset-0 z-40 overflow-hidden bg-[var(--background)]" data-quiz-chest-reward-layer>
          <QuizChestRewardGate
            tier={chestTier}
            totalPoints={chestTotalPoints}
            accuracy={resultPerformance.accuracy}
            missedReason={missedChestReason}
            missedProgress={missedChestProgress}
            onComplete={handleChestGateComplete}
            onActionPress={playResultActionPress}
            onRewardReady={onChestRewardReady ? handleChestRewardReady : undefined}
          />
        </div>
      ) : null}
      {missionAvailabilityChecking || missionRewardsVisible ? (
        <QuizMissionRewardsView
          visible={missionRewardsVisible}
          testMode={quizFlowTest}
          onInitialClaimableAvailabilityResolved={handleMissionAvailabilityResolved}
          onContinue={handleMissionRewardsContinue}
          onActionPress={playResultActionPress}
        />
      ) : null}
      {deckCardAdditionVisible ? (
        <Suspense fallback={null}>
          <QuizDeckCardAdditionView
            key={selectedLanguage ?? "en"}
            language={selectedLanguage ?? "en"}
            candidateCards={deckAdditionCandidateCards}
            onContinue={handleDeckCardAdditionContinue}
            onActionPress={playResultActionPress}
          />
        </Suspense>
      ) : null}
      {leaderboardProgressVisible ? (
        <QuizLeaderboardProgressView
          payload={resultLeaderboardPayload}
          loading={resultLeaderboardLoading}
          beforePosition={resultLeaderboardBeforePosition}
          previousViewerPoints={resultLeaderboardPreviousViewerPoints}
          onComplete={handleLeaderboardProgressComplete}
        />
      ) : null}
      {continuationMotivationVisible ? (
        <QuizContinuationMotivationView
          input={continuationInput}
          learningLanguage={selectedLanguage}
          hasMoreCardsToLearn={remainingActiveCards > 0}
          enterWithTransition={motivationEntering}
          onContinue={handleContinuationContinue}
          onExit={handleContinuationExit}
        />
      ) : null}
    </div>
  );
}

const RESULT_MEDAL_IMAGE_SRC = "/quiz/result-cards/star.webp?v=20261003-2";
const RESULT_MEDAL_CENTER_ICON_SIZE = 58;
const RESULT_MEDAL_COLLECT_PLAYBACK_RATE_STEP = 0.2;
const RESULT_MEDAL_COLLECT_MAX_PLAYBACK_RATE = 2.5;
const RESULT_MEDAL_HUD_PULSE_DURATION_MS = 350;
const RESULT_SUMMARY_EXIT_DURATION_MS = QUIZ_FLOW_TRANSITION_DURATION_MS;
const RESULT_MEDAL_PARTICLE_COUNT = 24;
const RESULT_MEDAL_PARTICLE_LIFETIME_MS = 760;

type ResultMedalParticle = {
  startX: string;
  startY: string;
  x: number;
  y: number;
  rotation: number;
  midX: number;
  midY: number;
  midRotation: number;
  size: number;
  duration: number;
  delay: number;
  color: string;
};

type ResultMedalParticleBurst = {
  burstId: number;
  center: RewardScatterRect;
  particles: ResultMedalParticle[];
};

function createResultMedalParticles(): ResultMedalParticle[] {
  const yellowColors = ["#fff176", "#ffeb3b", "#fdd835"];
  return Array.from({ length: RESULT_MEDAL_PARTICLE_COUNT }, () => {
    const startXValue = (Math.random() - 0.5) * 120;
    const startYValue = (Math.random() - 0.5) * 72;
    const angle = Math.random() * Math.PI * 2;
    const distance = 170 + Math.random() * 190;
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance;
    const rotation = (Math.random() - 0.5) * 420;

    return {
      startX: startXValue + "px",
      startY: startYValue + "px",
      x,
      y,
      rotation,
      midX: startXValue + (x - startXValue) * 0.42,
      midY: startYValue + (y - startYValue) * 0.42,
      midRotation: rotation * 0.42,
      size: 10 + Math.round(Math.random() * 10),
      duration: 440 + Math.round(Math.random() * 180),
      delay: Math.round(Math.random() * 70),
      color: yellowColors[Math.floor(Math.random() * yellowColors.length)],
    };
  });
}

type ResultMedalFlightRequest = {
  flightId: number;
  amount: number;
  source: RewardScatterRect;
  sources: RewardScatterRect[];
  target: RewardScatterRect;
  totalMedals: number;
};

function hasResultMedalScatterArea(
  rect: RewardScatterRect | null | undefined,
): rect is RewardScatterRect {
  return Boolean(
    rect &&
      rect.width > 0 &&
      rect.height > 0 &&
      Number.isFinite(rect.left) &&
      Number.isFinite(rect.top),
  );
}

export function ResultView({
  mode,
  presentationMode = "classic",
  results,
  selectedCount,
  quizSessionId = null,
  quizDurationSeconds = 0,
  chestOpened,
  quizFlowTest = false,
  performanceRewardTest = false,
  earnedPoints = 0,
  currentTotalPoints = 0,
  onRewardError,
  onRewardPersisted,
  onRewardRankUp,
  onResultActionPress,
  onContinue,
  coveredByOverlay = false,
  showMedalHud = true,
}: {
  mode: PracticeMode;
  presentationMode?: QuizPresentationMode;
  results: QuizResult;
  selectedCount: number | null;
  quizSessionId?: string | null;
  quizDurationSeconds?: number;
  chestOpened: boolean;
  quizFlowTest?: boolean;
  performanceRewardTest?: boolean;
  earnedPoints?: number;
  currentTotalPoints?: number;
  onRewardError?: () => void;
  onRewardPersisted?: (pointsBeforeAward: number) => Promise<QuizPerformanceRankUp | null>;
  onRewardRankUp?: (rank: RankDefinition) => void;
  onResultActionPress?: () => void;
  onContinue?: () => void;
  coveredByOverlay?: boolean;
  showMedalHud?: boolean;
  onRestart: () => void;
  onExit: () => void;
}) {
  const t = useT();
  const { locale } = useLocale();
  const { user, updateProfileField, refreshProfile } = useAuthSession();
  const requireAuthAction = useRequireAuthAction();
  const performance = getQuizPerformanceSummary(
    mode,
    results,
    selectedCount,
    chestOpened,
  );
  const medalRating = useMemo(() => {
    if (quizFlowTest) return 5;
    if (!quizSessionId) return 3;

    const accuracy = performance.accuracy;
    if (accuracy >= 90) return 5;
    if (accuracy >= 75) return 4;
    if (accuracy >= 60) return 3;
    if (accuracy >= 40) return 2;
    return 1;
  }, [performance.accuracy, quizFlowTest, quizSessionId]);
  const [displayedMedals, setDisplayedMedals] = useState(user?.profile.quizResultMedals ?? 0);
  const [medalPulse, setMedalPulse] = useState<number | null>(null);
  const [claimingMedals, setClaimingMedals] = useState(false);
  const [claimedMedals, setClaimedMedals] = useState(false);
  const [medalsFlightMounted, setMedalsFlightMounted] = useState(false);
  const [medalFlightRequests, setMedalFlightRequests] = useState<ResultMedalFlightRequest[]>([]);
  const [resultMedalStage, setResultMedalStage] = useState<"summary" | "medals">("summary");
  const [isResultSummaryExiting, setIsResultSummaryExiting] = useState(false);
  const [resultSummaryEntered, setResultSummaryEntered] = useState(false);
  const [resultCardTapGuardActive, setResultCardTapGuardActive] = useState(false);
  const [performancePointsArrived, setPerformancePointsArrived] = useState(0);
  const [medalRevealComplete, setMedalRevealComplete] = useState(false);
  const [medalFastForwardGuardActive, setMedalFastForwardGuardActive] = useState(false);
  const [medalClaimButtonVisible, setMedalClaimButtonVisible] = useState(false);
  const [openMenu, setOpenMenu] = useState<
    "correct" | "incorrect" | "learned" | null
  >(null);
  const resultViewRef = useRef<HTMLDivElement>(null);
  const [medalCenterFlight, setMedalCenterFlight] = useState<{
    sources: RewardScatterRect[];
    center: RewardScatterRect;
    target: RewardScatterRect;
    totalMedals: number;
    remaining: number;
  } | null>(null);
  const [medalParticleBursts, setMedalParticleBursts] = useState<ResultMedalParticleBurst[]>([]);
  const [medalClaimError, setMedalClaimError] = useState(false);
  const isMedalCenterFlightActive = medalCenterFlight !== null;
  const [medalCenterTapReady, setMedalCenterTapReady] = useState(false);
  const medalSourceRef = useRef<HTMLDivElement>(null);
  const medalTargetRef = useRef<HTMLSpanElement>(null);
  const medalCollectSoundCountRef = useRef(0);
  const medalPulseSequenceRef = useRef(0);
  const medalPulseTimerRef = useRef<number | null>(null);
  const resultSummaryExitTimerRef = useRef<number | null>(null);
  const medalFastForwardGuardTimerRef = useRef<number | null>(null);
  const medalFlightSequenceRef = useRef(0);
  const medalParticleBurstSequenceRef = useRef(0);
  const medalParticleBurstTimersRef = useRef(new Map<number, number>());
  const activeMedalFlightsRef = useRef(0);
  const medalRemainingRef = useRef(0);
  const medalCollectionInputCountRef = useRef(0);
  const medalClaimTotalRef = useRef<number | null>(null);
  const medalClaimFailedRef = useRef(false);
  const medalAdvanceScheduledRef = useRef(false);
  const medalContinueNotifiedRef = useRef(false);
  const isResultTest = !quizSessionId;

  const performanceRewardInput = useMemo(() => {
    if (!selectedCount) return null;
    const bonusCorrect = results.bonusCorrect ?? 0;
    const bonusIncorrect = results.bonusIncorrect ?? 0;

    return {
      selectedCount,
      durationSeconds: Math.max(0, Math.round(quizDurationSeconds)),
      correctAnswerCount: results.correct.length + bonusCorrect,
      answeredCount: results.correct.length + results.incorrect.length + bonusCorrect + bonusIncorrect,
      correctCardCount: results.correct.length,
      learnedCardCount: results.learned.length,
    };
  }, [quizDurationSeconds, results.bonusCorrect, results.bonusIncorrect, results.correct.length, results.incorrect.length, results.learned.length, selectedCount]);

  const hasPerformanceRewardSequence = Boolean(
    mode === "active" &&
    (performanceRewardTest || (!quizFlowTest && user && quizSessionId)) &&
    performanceRewardInput &&
    (getQuizPerformanceRewardBreakdown(performanceRewardInput)?.totalPoints ?? 0) > 0,
  );
  const [performanceRewardsAnimationComplete, setPerformanceRewardsAnimationComplete] = useState(false);
  const [performanceRewardRankCheckComplete, setPerformanceRewardRankCheckComplete] = useState(false);
  const [performanceRewardRankUp, setPerformanceRewardRankUp] = useState<QuizPerformanceRankUp | null>(null);
  const [performanceRankOverlayPresented, setPerformanceRankOverlayPresented] = useState(false);
  const [performanceRewardSafetyElapsed, setPerformanceRewardSafetyElapsed] = useState(false);
  const isPerformanceContinueLocked = getIsQuizPerformanceContinueLocked({
    hasRewardSequence: hasPerformanceRewardSequence,
    animationsComplete: performanceRewardsAnimationComplete,
    rankCheckComplete: performanceRewardRankCheckComplete,
    rankUp: performanceRewardRankUp,
    rankOverlayPresented: performanceRankOverlayPresented,
    failsafeElapsed: performanceRewardSafetyElapsed,
  });

  const handlePerformancePointsArrive = useCallback((amount: number) => {
    setPerformancePointsArrived((current) => current + amount);
  }, []);

  const handlePerformanceRewardsFinished = useCallback(() => {
    setPerformanceRewardsAnimationComplete(true);
  }, []);

  const handlePerformanceRankCheckComplete = useCallback((rankUp: QuizPerformanceRankUp | null) => {
    setPerformanceRewardRankUp(rankUp);
    setPerformanceRewardRankCheckComplete(true);
    if (rankUp) {
      onRewardRankUp?.(rankUp.rank);
    }
  }, [onRewardRankUp]);

  const handlePerformanceRankOverlayPresented = useCallback(() => {
    setPerformanceRankOverlayPresented(true);
  }, []);

  const handlePerformanceRankOverlayClose = useCallback(() => {
    setPerformanceRewardRankUp(null);
    setPerformanceRankOverlayPresented(false);
  }, []);

  useEffect(() => {
    const safetyTimer = window.setTimeout(() => {
      setPerformanceRewardSafetyElapsed(true);
    }, QUIZ_PERFORMANCE_REWARD_CONTINUE_FAILSAFE_MS);
    return () => window.clearTimeout(safetyTimer);
  }, []);

  useEffect(() => {
    if (resultSummaryEntered || resultMedalStage === "medals") return;
    const fallbackTimer = window.setTimeout(() => setResultSummaryEntered(true), 1100);
    return () => window.clearTimeout(fallbackTimer);
  }, [resultMedalStage, resultSummaryEntered]);

  useLayoutEffect(() => {
    if (coveredByOverlay || resultMedalStage !== "summary") {
      setResultCardTapGuardActive(false);
      return;
    }

    setResultCardTapGuardActive(true);
    const timer = window.setTimeout(
      () => setResultCardTapGuardActive(false),
      QUIZ_END_ACTION_TAP_GUARD_GRACE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [coveredByOverlay, resultMedalStage]);

  useEffect(() => {
    return () => {
      if (medalPulseTimerRef.current !== null) {
        window.clearTimeout(medalPulseTimerRef.current);
      }
      if (resultSummaryExitTimerRef.current !== null) {
        window.clearTimeout(resultSummaryExitTimerRef.current);
      }
      if (medalFastForwardGuardTimerRef.current !== null) {
        window.clearTimeout(medalFastForwardGuardTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isMedalCenterFlightActive || typeof window === "undefined") return;

    const isMobileViewport = window.matchMedia?.("(max-width: 1023px)").matches ?? false;
    if (!isMobileViewport) return;

    const guardState = {
      ...(window.history.state ?? {}),
      __foxiesDeckMedalCollection: true,
    };
    window.history.pushState(guardState, "", window.location.href);

    const handleMedalCollectionPopState = () => {
      window.history.pushState(guardState, "", window.location.href);
    };

    window.addEventListener("popstate", handleMedalCollectionPopState);

    return () => {
      window.removeEventListener("popstate", handleMedalCollectionPopState);
      if (window.history.state?.__foxiesDeckMedalCollection) {
        const cleanState = { ...(window.history.state as Record<string, unknown>) };
        delete cleanState.__foxiesDeckMedalCollection;
        // Do not navigate back while the result flow is settling. The guard
        // entry is only an input shield; calling history.back() here can
        // restore the previous result snapshot and restart the medal flow.
        window.history.replaceState(cleanState, "", window.location.href);
      }
    };
  }, [isMedalCenterFlightActive]);

  useEffect(() => {
    if (!claimingMedals && !claimedMedals) {
      setDisplayedMedals(user?.profile.quizResultMedals ?? 0);
    }
  }, [claimingMedals, claimedMedals, user?.profile.quizResultMedals]);

  useEffect(() => {
    if (!medalRevealComplete) return;

    const revealTimer = window.setTimeout(() => {
      setMedalClaimButtonVisible(true);
    });

    return () => window.clearTimeout(revealTimer);
  }, [medalRevealComplete]);

  const playMedalCollectSound = useCallback(() => {
    const playbackRate = Math.min(
      RESULT_MEDAL_COLLECT_MAX_PLAYBACK_RATE,
      1 + medalCollectSoundCountRef.current * RESULT_MEDAL_COLLECT_PLAYBACK_RATE_STEP,
    );
    playSoundEffect("result-medal-collect", { playbackRate });
    medalCollectSoundCountRef.current += 1;
  }, []);

  useEffect(() => () => {
    for (const timer of medalParticleBurstTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    medalParticleBurstTimersRef.current.clear();
  }, []);

  const startMedalParticleBurst = useCallback((center: RewardScatterRect) => {
    const burstId = ++medalParticleBurstSequenceRef.current;
    setMedalParticleBursts((bursts) => [...bursts, {
      burstId,
      center,
      particles: createResultMedalParticles(),
    }]);

    const timer = window.setTimeout(() => {
      medalParticleBurstTimersRef.current.delete(burstId);
      setMedalParticleBursts((bursts) => bursts.filter((burst) => burst.burstId !== burstId));
    }, RESULT_MEDAL_PARTICLE_LIFETIME_MS);
    medalParticleBurstTimersRef.current.set(burstId, timer);
  }, []);

  const startMedalCollection = useCallback((
    currentMedals: number,
    totalMedals: number,
    target: RewardScatterRect,
    sourceRects: RewardScatterRect[],
  ) => {
    const center: RewardScatterRect = {
      left: window.innerWidth / 2 - RESULT_MEDAL_CENTER_ICON_SIZE / 2,
      top: window.innerHeight / 2 - RESULT_MEDAL_CENTER_ICON_SIZE / 2,
      width: RESULT_MEDAL_CENTER_ICON_SIZE,
      height: RESULT_MEDAL_CENTER_ICON_SIZE,
    };

    setDisplayedMedals(currentMedals);
    setMedalsFlightMounted(false);
    setMedalCenterTapReady(false);
    setMedalPulse(null);
    medalCollectSoundCountRef.current = 0;
    medalCollectionInputCountRef.current = 0;
    medalFlightSequenceRef.current = 0;
    activeMedalFlightsRef.current = 0;
    setMedalFlightRequests([]);
    medalClaimTotalRef.current = null;
    medalClaimFailedRef.current = false;
    setMedalClaimError(false);
    medalAdvanceScheduledRef.current = false;
    medalContinueNotifiedRef.current = false;
    medalRemainingRef.current = medalRating;
    const resolvedSourceRects = Array.from(
      { length: medalRating },
      (_, index) => sourceRects[index] ?? sourceRects[0] ?? center,
    );
    setMedalCenterFlight({
      center,
      sources: resolvedSourceRects,
      target,
      totalMedals,
      remaining: medalRating,
    });
    // The collector intentionally reacts only to a later pointer-down event.
    // The claim action is dispatched as a click, which Android can synthesize
    // after this overlay has mounted. Keeping the collector click-free makes
    // that original interaction incapable of collecting the first medal.
    setMedalCenterTapReady(true);
  }, [medalRating]);

  const collectNextMedal = useCallback(() => {
    if (!medalCenterFlight || !medalCenterTapReady) return;

    const remaining = medalRemainingRef.current;
    if (remaining <= 0) return;

    medalCollectionInputCountRef.current += 1;
    medalRemainingRef.current = remaining - 1;
    playMedalCollectSound();
    vibrate("result-medal-collect");
    startMedalParticleBurst(medalCenterFlight.center);
    setMedalCenterFlight((current) => current ? { ...current, remaining: current.remaining - 1 } : current);
    const flightRequest: ResultMedalFlightRequest = {
      flightId: ++medalFlightSequenceRef.current,
      amount: 1,
      source: medalCenterFlight.center,
      sources: [medalCenterFlight.center],
      target: medalCenterFlight.target,
      totalMedals: medalCenterFlight.totalMedals,
    };
    activeMedalFlightsRef.current += 1;
    setMedalFlightRequests((current) => [...current, flightRequest]);
  }, [medalCenterFlight, medalCenterTapReady, playMedalCollectSound, startMedalParticleBurst]);

  const collectMedals = useCallback(() => {
    if (claimingMedals || claimedMedals) return;

    vibrate("result-medal-collect");

    const currentMedals = user?.profile.quizResultMedals ?? 0;
    const source = medalSourceRef.current?.getBoundingClientRect();
    const target = medalTargetRef.current?.getBoundingClientRect();
    const sources = medalSourceRef.current
      ? Array.from(
          medalSourceRef.current.querySelectorAll<HTMLElement>('[data-quiz-medal="filled"]'),
        ).map((element) => element.getBoundingClientRect())
      : [];
    if (isResultTest) {
      if (!hasResultMedalScatterArea(source) || !hasResultMedalScatterArea(target)) {
        // The result screen can briefly reflow while its HUD portal is being
        // mounted. Keep the medal stage open instead of advancing to the
        // parent flow with no collection geometry; the user can retry once
        // the target is available.
        setClaimingMedals(false);
        setMedalCenterTapReady(false);
        return;
      }

      setClaimingMedals(true);
      startMedalCollection(
        currentMedals,
        currentMedals + medalRating,
        target,
        (sources.length > 0 ? sources : [source]).reverse(),
      );
      return;
    }

    if (!user) {
      // Learn is auth-gated, so this is only a transient session state. Never
      // close the medal stage automatically when the auth object is not ready.
      setClaimingMedals(false);
      return;
    }

    requireAuthAction(() => {
      setClaimingMedals(true);
      const currentProfileMedals = user.profile.quizResultMedals ?? 0;
      const currentSource = medalSourceRef.current?.getBoundingClientRect();
      const currentTarget = medalTargetRef.current?.getBoundingClientRect();
      const currentSources = medalSourceRef.current
        ? Array.from(
            medalSourceRef.current.querySelectorAll<HTMLElement>('[data-quiz-medal="filled"]'),
          ).map((element) => element.getBoundingClientRect())
        : [];
      if (
        !hasResultMedalScatterArea(currentSource) ||
        !hasResultMedalScatterArea(currentTarget)
      ) {
        setClaimingMedals(false);
        return;
      }

      startMedalCollection(
        currentProfileMedals,
        currentProfileMedals + medalRating,
        currentTarget,
        (currentSources.length > 0 ? currentSources : [currentSource]).reverse(),
      );

      void (async () => {
        let result: Awaited<ReturnType<typeof claimQuizResultMedals>>;
        try {
          result = await claimQuizResultMedals(quizSessionId, medalRating);
        } catch {
          result = { success: false, error: "database_error" };
        }

        if (!result.success || typeof result.totalMedals !== "number") {
          medalClaimFailedRef.current = true;
          medalRemainingRef.current = 0;
          activeMedalFlightsRef.current = 0;
          medalCollectionInputCountRef.current = 0;
          setDisplayedMedals(currentProfileMedals);
          setClaimingMedals(false);
          setMedalClaimError(true);
          setMedalFlightRequests([]);
          setMedalCenterFlight((current) => current
            ? { ...current, remaining: 0 }
            : current);
          setMedalCenterTapReady(false);
          return;
        }

        if (result.awarded === false) {
          // The session was already claimed by an earlier request. The server
          // still returned the authoritative balance, so keep this collection
          // session alive and let the user finish the visible medal flights.
          // Closing here without notifying the parent leaves the result screen
          // mounted and looks like a return to the previous screen.
          const totalMedals = result.totalMedals;
          medalClaimTotalRef.current = totalMedals;
          setMedalCenterFlight((current) => current
            ? { ...current, totalMedals }
            : current);
          return;
        }

        const totalMedals = result.totalMedals;
        medalClaimTotalRef.current = totalMedals;
        setMedalCenterFlight((current) =>
          current ? { ...current, totalMedals } : current,
        );
      })();
    });
  }, [claimedMedals, claimingMedals, isResultTest, medalRating, onContinue, requireAuthAction, startMedalCollection, updateProfileField, user]);
  const resultCards = [
    {
      key: "correct" as const,
      icon: Check,
      label: t("quiz.resultCorrect"),
      count: results.correct.length,
      tone: "emerald" as const,
    },
    {
      key: "incorrect" as const,
      icon: X,
      label: t("quiz.resultIncorrect"),
      count: results.incorrect.length,
      tone: "rose" as const,
    },
    ...(mode === "active"
      ? [
          {
            key: "learned" as const,
            icon: Trophy,
            label: t("quiz.resultLearned"),
            count: results.learned.length,
            tone: "amber" as const,
          },
      ]
    : []),
  ];
  const menuConfig = {
    correct: { title: t("quiz.resultCorrect"), cards: results.correct, tone: "emerald" as const },
    incorrect: { title: t("quiz.resultIncorrect"), cards: results.incorrect, tone: "rose" as const },
    learned: { title: t("quiz.resultLearned"), cards: results.learned, tone: "amber" as const },
  } as const;
  const resultFinishedTitle = presentationMode === "easy"
    ? t("quiz.practiceResultFinishedTitle")
    : t("quiz.resultFinishedTitle");
  const title = canUseSuperWater(locale)
    ? formatSuperWaterText(locale, resultFinishedTitle)
    : resultFinishedTitle;
  const resultMessageKey = getPresentationResultMessageKey(
    getQuizResultMessageKey(performance.messageKeys, results, selectedCount, chestOpened),
    presentationMode,
  );
  const performanceMessage = canUseSuperWater(locale)
    ? formatSuperWaterText(
        locale,
        t(resultMessageKey),
      )
    : t(resultMessageKey);
  const performanceMessageText = performanceMessage.replace(/^[^\p{L}\p{N}]+/u, "");
  const totalPointsEarned = Number.isFinite(earnedPoints)
    ? Math.max(0, Math.floor(earnedPoints))
    : 0;
  const resultStats = [
    {
      key: "points",
      label: formatSuperWaterUppercaseText(locale, t("quiz.resultTotalXp")),
      value: formatSuperWaterText(locale, formatNumber(locale, totalPointsEarned + performancePointsArrived)),
      icon: Star,
      className: "border-yellow-400 bg-transparent text-yellow-300",
      headerClassName: "bg-yellow-400",
    },
    {
      key: "accuracy",
      label: formatSuperWaterUppercaseText(locale, t("quiz.resultAccuracy")),
      value: `${formatNumber(locale, performance.accuracy)}%`,
      icon: Target,
      className: "border-lime-400 bg-transparent text-lime-300",
      headerClassName: "bg-lime-400",
    },
    {
      key: "time",
      label: formatSuperWaterUppercaseText(locale, t("quiz.resultTime")),
      value: formatQuizDuration(quizDurationSeconds),
      icon: Timer,
      className: "border-sky-400 bg-transparent text-sky-300",
      headerClassName: "bg-sky-400",
    },
  ] as const;
  const claimLabel = canUseSuperWater(locale)
    ? formatSuperWaterText(locale, t("quiz.claimMedals"))
    : t("quiz.claimMedals");
  const continueLabel = canUseSuperWater(locale)
    ? formatSuperWaterText(locale, t("quiz.continue"))
    : t("quiz.continue");
  const isMedalStage = resultMedalStage === "medals";
  const isCollectingMedals = claimingMedals && !claimedMedals;
  const fastForwardResultExit = useCallback(() => {
    if (!isResultSummaryExiting) return false;
    if (resultSummaryExitTimerRef.current !== null) {
      window.clearTimeout(resultSummaryExitTimerRef.current);
      resultSummaryExitTimerRef.current = null;
    }
    setResultMedalStage("medals");
    setIsResultSummaryExiting(false);
    return true;
  }, [isResultSummaryExiting]);
  useQuizAnimationFastForward(fastForwardResultExit, true, 90);

  const handleResultPrimaryAction = useCallback(() => {
    if (
      !isMedalStage &&
      (isPerformanceContinueLocked || (isResultSummaryExiting && !performanceRewardSafetyElapsed))
    ) return;

    if (!isMedalStage && isResultSummaryExiting && resultSummaryExitTimerRef.current !== null) {
      window.clearTimeout(resultSummaryExitTimerRef.current);
      resultSummaryExitTimerRef.current = null;
    }

    onResultActionPress?.();
    if (!onResultActionPress) {
      playSoundEffect("result-action-press");
    }

    if (!isMedalStage) {
      setIsResultSummaryExiting(true);
      resultSummaryExitTimerRef.current = window.setTimeout(() => {
        resultSummaryExitTimerRef.current = null;
        setResultMedalStage("medals");
        setIsResultSummaryExiting(false);
      }, RESULT_SUMMARY_EXIT_DURATION_MS);
      return;
    }

    collectMedals();
  }, [collectMedals, isMedalStage, isPerformanceContinueLocked, isResultSummaryExiting, onResultActionPress, performanceRewardSafetyElapsed]);

  return (
    <div
      ref={resultViewRef}
      data-quiz-result-view
      data-quiz-end-triple-tap-screen
      data-quiz-end-action-tap-guard-active={resultCardTapGuardActive ? "true" : "false"}
      data-quiz-result-stage={isMedalStage ? "medals" : "summary"}
      data-transition-state={coveredByOverlay ? "hidden" : isResultSummaryExiting ? "exiting" : "visible"}
      aria-hidden={coveredByOverlay}
      className={cn(
        "relative isolate flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--background)] text-center",
        coveredByOverlay && "invisible pointer-events-none",
      )}
    >
      <main
        className={cn(
          "flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden transition-opacity duration-500",
          isCollectingMedals ? "pointer-events-none opacity-0" : "opacity-100",
        )}
      >
        <div
          key={isMedalStage ? "result-medals" : "result-summary"}
          className={cn(
            "flex h-full max-h-full w-full flex-col items-center justify-center overflow-y-auto px-3 py-3 sm:px-4 sm:py-4",
            isResultSummaryExiting && "quiz-flow-exit-left",
            isMedalStage && "quiz-flow-enter-right",
          )}
          data-result-summary-box
        >
        <h1
          data-result-finished-title
          className={cn(
            "shrink-0 text-4xl font-bold leading-tight text-white sm:text-6xl",
            "result-stagger-enter",
            canUseSuperWater(locale) && "font-super-water",
          )}
          style={{ "--result-stagger-delay": "100ms" } as CSSProperties}
        >
          {title}
        </h1>

        <p
          data-result-performance-message
          className={cn(
            "result-stagger-enter mt-1 shrink-0 text-sm font-bold uppercase leading-none text-white/55 sm:text-base",
          )}
          style={{ "--result-stagger-delay": "160ms" } as CSSProperties}
        >
          {performanceMessageText}
        </p>

          <div className="mt-8 flex min-h-[188px] w-full items-center justify-center">
            {!isMedalStage ? (
              <div
                className="w-full"
                data-result-summary-metrics
              >
                <div
                  className="result-stagger-enter flex w-full items-center justify-center gap-2 sm:gap-3"
                  style={{ "--result-stagger-delay": "220ms" } as CSSProperties}
                  data-result-stats
                >
                  {resultStats.map(({ key, label, value, icon: Icon, className, headerClassName }) => (
                    <div
                      key={key}
                      data-result-stat={key}
                      className={cn(
                        "flex aspect-[778/700] w-[98px] shrink-0 flex-col items-center overflow-hidden rounded-2xl border-2 bg-transparent p-0 text-center",
                        className,
                      )}
                    >
                      <span className={cn(
                        "flex w-full shrink-0 items-center justify-center px-1 py-2 text-[0.58rem] font-bold uppercase leading-none text-[var(--background)] sm:py-2.5 sm:text-xs",
                        headerClassName,
                      )} data-result-stat-label>
                        {label}
                      </span>
                      <div className={cn("flex min-h-0 flex-1 items-center justify-center gap-1 text-lg font-bold leading-none sm:text-xl", key === "points" && canUseSuperWater(locale) && "font-super-water")}>
                        <Icon className="size-5 shrink-0" strokeWidth={3} aria-hidden="true" />
                        <span>{value}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div
                  className="result-stagger-enter mt-3 flex w-full items-center justify-center gap-2 sm:mt-4 sm:gap-3"
                  style={{ "--result-stagger-delay": "340ms" } as CSSProperties}
                  data-result-summary-cards
                >
                  {resultCards.map((card) => (
                    <ResultCard
                      key={card.key}
                      resultKey={card.key}
                      icon={card.icon}
                      label={card.label}
                      count={card.count}
                      disabled={card.count === 0}
                      onClick={(event) => {
                        const openCardMenu = () => setOpenMenu(card.key);
                        if (event.detail === 0) {
                          openCardMenu();
                          return;
                        }
                        const screen = resultViewRef.current;
                        if (!screen) return;
                        runQuizEndActionAfterSingleTap(
                          screen,
                          openCardMenu,
                          QUIZ_END_CONTINUE_TRIPLE_TAP_WINDOW_MS,
                        );
                      }}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div
                className="flex w-full items-center justify-center"
                data-result-medal-content
              >
                <div
                  ref={medalSourceRef}
                  className={cn(
                    "mx-auto w-full max-w-[310px] shrink-0 transition-opacity duration-200",
                    (claimingMedals || claimedMedals) && medalsFlightMounted
                      ? "opacity-0"
                      : "result-stagger-enter",
                  )}
                  style={{ "--result-stagger-delay": "220ms" } as CSSProperties}
                  data-result-earned-medals
                >
                  <QuizMedalRating
                    rating={medalRating}
                    className="origin-center scale-[1.06] w-full max-w-[310px] justify-center px-2 sm:px-4"
                    sequentialReveal
                    onRevealComplete={(wasFastForwarded) => {
                      setMedalRevealComplete(true);
                      if (!wasFastForwarded) return;

                      setMedalFastForwardGuardActive(true);
                      if (medalFastForwardGuardTimerRef.current !== null) {
                        window.clearTimeout(medalFastForwardGuardTimerRef.current);
                      }
                      medalFastForwardGuardTimerRef.current = window.setTimeout(() => {
                        medalFastForwardGuardTimerRef.current = null;
                        setMedalFastForwardGuardActive(false);
                      }, 700);
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <div
            className={cn(
              "relative flex w-full shrink-0 justify-center pt-3 sm:pt-4",
              "mt-8 translate-y-[30px]",
              !isMedalStage && !isResultSummaryExiting && "result-stagger-enter",
              isResultSummaryExiting && "pointer-events-none",
            )}
            style={{
              "--result-stagger-delay": "460ms",
            } as CSSProperties}
            onAnimationEnd={(event) => {
              if (
                event.target === event.currentTarget &&
                event.animationName === "result-stagger-scale-in"
              ) {
                setResultSummaryEntered(true);
              }
            }}
          >
            {isMedalStage ? (
              <button
                key="claim-medals"
                type="button"
                onClick={handleResultPrimaryAction}
                disabled={!medalRevealComplete || !medalClaimButtonVisible || medalFastForwardGuardActive || claimingMedals || claimedMedals}
                data-quiz-end-continue-locked={medalFastForwardGuardActive ? "true" : undefined}
                data-quiz-medal-fast-forward-guard={medalFastForwardGuardActive ? "true" : undefined}
                data-no-tap-vibrate
                data-result-primary-action
                data-result-claim-medals="true"
                data-quiz-end-triple-tap-action
                style={
                  {
                    "--result-stagger-delay": "0ms",
                    opacity: medalClaimButtonVisible ? undefined : 0,
                  } as CSSProperties
                }
                className={cn(
                  "pointer-events-auto flex h-14 w-[calc(100%-2rem)] max-w-[400px] items-center justify-center rounded-xl px-5 text-lg font-bold shadow-[0_6px_0_rgba(0,0,0,0.22)] transition-[opacity,transform] active:translate-y-1 active:shadow-[0_2px_0_rgba(0,0,0,0.22)] disabled:pointer-events-none disabled:opacity-60 sm:h-16 sm:text-xl",
                  !medalClaimButtonVisible && "pointer-events-none opacity-0 disabled:!opacity-0",
                  medalClaimButtonVisible && "result-stagger-enter",
                  canUseSuperWater(locale) && "font-super-water",
                  "bg-[#f5a900] text-white",
                )}
              >
                {claimLabel}
              </button>
            ) : (
              <button
                key="continue"
                type="button"
                onClick={handleResultPrimaryAction}
                disabled={(isResultSummaryExiting && !performanceRewardSafetyElapsed) || isPerformanceContinueLocked}
                aria-busy={isPerformanceContinueLocked}
                data-result-primary-action
                data-quiz-end-continue
                data-performance-rewards-locked={isPerformanceContinueLocked ? "true" : "false"}
                className={cn(
                  "pointer-events-auto flex h-14 w-[calc(100%-2rem)] max-w-[400px] items-center justify-center rounded-xl bg-emerald-500 px-5 text-lg font-bold text-white shadow-[0_6px_0_rgba(0,0,0,0.22)] transition-[opacity,transform] active:translate-y-1 active:shadow-[0_2px_0_rgba(0,0,0,0.22)] disabled:pointer-events-none disabled:opacity-60 sm:h-16 sm:text-xl",
                  canUseSuperWater(locale) && "font-super-water",
                )}
              >
                {continueLabel}
              </button>
            )}
          </div>
        </div>
      </main>

      {openMenu ? (
        <ResultMenu
          title={menuConfig[openMenu].title}
          cards={menuConfig[openMenu].cards}
          tone={menuConfig[openMenu].tone}
          onClose={() => setOpenMenu(null)}
        />
      ) : null}

      {performanceRewardRankUp &&
      (performanceRewardsAnimationComplete || performanceRewardSafetyElapsed) ? (
        <RankUpMenu
          rank={performanceRewardRankUp.rank}
          fromRank={performanceRewardRankUp.fromRank}
          disableRapidScreenSkip
          firmCloseVibration
          onClose={handlePerformanceRankOverlayClose}
          onOpen={handlePerformanceRankOverlayPresented}
          zIndex={300}
        />
      ) : null}

      {!isMedalStage &&
      mode === "active" &&
      (performanceRewardTest || (!quizFlowTest && user && quizSessionId)) &&
      performanceRewardInput ? (
        <QuizPerformanceRewardSequence
          sessionId={performanceRewardTest || quizFlowTest ? null : quizSessionId}
          input={performanceRewardInput}
          currentTotalPoints={currentTotalPoints}
          entered={resultSummaryEntered}
          exiting={isResultSummaryExiting}
          onPointsArrive={handlePerformancePointsArrive}
          onRewardsFinished={handlePerformanceRewardsFinished}
          onRankCheckComplete={handlePerformanceRankCheckComplete}
          onAwardError={onRewardError}
          onAwardPersisted={onRewardPersisted}
          testMode={performanceRewardTest || quizFlowTest}
        />
      ) : null}

      {showMedalHud && isMedalStage && typeof document !== "undefined"
        ? createPortal(
            <div
              className="result-stagger-enter pointer-events-none fixed left-4 top-4 z-[260]"
              style={{ "--result-stagger-delay": "80ms" } as CSSProperties}
            >
              <RewardMedalHud
                medals={displayedMedals}
                pulse={medalPulse === null ? null : { key: medalPulse }}
                targetRef={medalTargetRef}
                size="large"
                showBackground={false}
                superWater
                className="rounded-xl pr-3"
              />
            </div>,
            document.body,
          )
        : null}

      {medalFlightRequests.map((flightRequest) => (
        <RewardScatter
          key={flightRequest.flightId}
          medals={{
            amount: flightRequest.amount,
            source: flightRequest.source,
            sources: flightRequest.sources,
            target: flightRequest.target,
            placement: { origin: "center" },
            scatterOffset: { x: -48, y: -44 },
            iconSize: RESULT_MEDAL_CENTER_ICON_SIZE,
            zIndex: 200,
            arrivalSoundEffect: "points",
          }}
          onMedalArrive={(amountAwarded) => {
            if (medalClaimFailedRef.current) return;
            setDisplayedMedals((current) => current + amountAwarded);
            medalPulseSequenceRef.current += 1;
            setMedalPulse(medalPulseSequenceRef.current);
          }}
          onMedalsStart={() => {
            if (!medalClaimFailedRef.current) {
              setMedalsFlightMounted(true);
            }
          }}
          onMedalsUnavailable={() => {
            if (medalClaimFailedRef.current) return;

            activeMedalFlightsRef.current = Math.max(0, activeMedalFlightsRef.current - 1);
            setMedalFlightRequests((current) => current.filter((item) => item.flightId !== flightRequest.flightId));
            medalRemainingRef.current += 1;
            setMedalCenterFlight((current) => current
              ? { ...current, remaining: current.remaining + 1 }
              : current);
            setClaimingMedals(false);
            setMedalsFlightMounted(false);
            setMedalCenterTapReady(true);
          }}
          onMedalsComplete={() => {
            if (medalClaimFailedRef.current) return;
            activeMedalFlightsRef.current = Math.max(0, activeMedalFlightsRef.current - 1);
            setMedalFlightRequests((current) => current.filter((item) => item.flightId !== flightRequest.flightId));

            if (activeMedalFlightsRef.current > 0) return;

            if (medalRemainingRef.current > 0) {
              setMedalsFlightMounted(false);
              return;
            }

            // A scatter cannot advance the parent flow unless it was started
            // by an explicit tap on the armed center collection layer.
            if (medalCollectionInputCountRef.current === 0) {
              setMedalsFlightMounted(false);
              return;
            }

            if (medalAdvanceScheduledRef.current) return;
            medalAdvanceScheduledRef.current = true;

            if (medalPulseTimerRef.current !== null) {
              window.clearTimeout(medalPulseTimerRef.current);
            }
            medalPulseTimerRef.current = window.setTimeout(() => {
              medalPulseTimerRef.current = null;
              if (
                medalClaimFailedRef.current ||
                medalCollectionInputCountRef.current === 0 ||
                medalRemainingRef.current > 0 ||
                activeMedalFlightsRef.current > 0
              ) {
                medalAdvanceScheduledRef.current = false;
                return;
              }
              const finalMedals = medalClaimTotalRef.current ?? flightRequest.totalMedals;
              setDisplayedMedals(finalMedals);
              setClaimingMedals(false);
              setMedalsFlightMounted(false);
              setClaimedMedals(true);
              setMedalCenterFlight(null);
              setMedalCenterTapReady(false);
              setMedalFlightRequests([]);
              updateProfileField({ quizResultMedals: finalMedals });
              void refreshProfile();
              if (medalContinueNotifiedRef.current) return;
              medalContinueNotifiedRef.current = true;
              onContinue?.();
            }, RESULT_MEDAL_HUD_PULSE_DURATION_MS);
          }}
        />
      ))}

      {medalCenterFlight && typeof document !== "undefined"
        ? createPortal(
            <div
              className="pointer-events-none fixed inset-0 z-[320] touch-none select-none overscroll-none"
              data-result-medal-center-flight
            >
              {medalClaimError ? (
                <div className="pointer-events-auto fixed inset-0 z-[322] flex items-center justify-center bg-black/35 px-6">
                  <button
                    type="button"
                    onClick={() => {
                      setMedalClaimError(false);
                      collectMedals();
                    }}
                    data-no-tap-vibrate
                    className={cn(
                      "rounded-xl bg-[#f5a900] px-8 py-4 text-lg font-bold text-white shadow-[0_6px_0_rgba(0,0,0,0.22)] active:translate-y-1 active:shadow-[0_2px_0_rgba(0,0,0,0.22)]",
                      canUseSuperWater(locale) && "font-super-water",
                    )}
                  >
                    {t("common.retry")}
                  </button>
                </div>
              ) : medalCenterTapReady && medalCenterFlight.remaining > 0 ? (
                <button
                  type="button"
                  className="pointer-events-auto fixed inset-0 z-[321] cursor-pointer appearance-none touch-none border-0 bg-transparent p-0 focus-visible:outline-none"
                  onPointerDown={(event) => {
                    // A distinct pointer-down is required for every medal.
                    // Do not move this to onClick: mobile WebViews may deliver
                    // the claim button's delayed synthetic click to this layer.
                    event.preventDefault();
                    event.stopPropagation();
                    collectNextMedal();
                  }}
                  onClick={(event) => {
                    // Keep the button semantically interactive, but explicitly
                    // swallow synthesized clicks so they can never collect.
                    event.preventDefault();
                    event.stopPropagation();
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    event.stopPropagation();
                    collectNextMedal();
                  }}
                  data-no-tap-vibrate
                  data-result-medal-center-collector
                  aria-label={claimLabel}
                />
              ) : null}
              {Array.from({ length: medalCenterFlight.remaining }, (_, index) => {
                const centerX = medalCenterFlight.center.left;
                const centerY = medalCenterFlight.center.top;

                return (
                  <span
                    key={`center-medal-${index}`}
                    aria-hidden="true"
                    className="result-medal-center-flight fixed left-0 top-0 z-[322] block"
                    data-result-center-medal
                    style={{
                      width: RESULT_MEDAL_CENTER_ICON_SIZE,
                      height: RESULT_MEDAL_CENTER_ICON_SIZE,
                      "--result-medal-center-x": `${centerX}px`,
                      "--result-medal-center-y": `${centerY}px`,
                    } as CSSProperties}
                  >
                    <span
                      className="result-medal-center-wobble block size-full"
                    >
                      <img
                        src={RESULT_MEDAL_IMAGE_SRC}
                        alt=""
                        width={RESULT_MEDAL_CENTER_ICON_SIZE}
                        height={RESULT_MEDAL_CENTER_ICON_SIZE}
                        draggable={false}
                        className="size-full object-contain"
                      />
                    </span>
                  </span>
                );
              })}
            </div>,
            document.body,
          )
        : null}
      {medalParticleBursts.length > 0 && typeof document !== "undefined"
        ? createPortal(
            <div
              className="pointer-events-none fixed inset-0 z-[150]"
              data-result-medal-particle-layer
              aria-hidden="true"
            >
              {medalParticleBursts.map((burst) => (
                <span
                  key={burst.burstId}
                  className="pointer-events-none fixed block size-0"
                  style={{
                    left: burst.center.left + burst.center.width / 2,
                    top: burst.center.top + burst.center.height / 2,
                  }}
                  data-result-medal-particle-burst={burst.burstId}
                >
                  {burst.particles.map((particle, index) => (
                    <span
                      key={burst.burstId + "-" + index}
                      className="streak-count-particle absolute left-1/2 top-1/2 block rounded-[2px]"
                      style={{
                        width: particle.size,
                        height: particle.size,
                        backgroundColor: particle.color,
                        animationDuration: particle.duration + "ms",
                        animationDelay: particle.delay + "ms",
                        "--particle-x": particle.x + "px",
                        "--particle-y": particle.y + "px",
                        "--particle-rotation": particle.rotation + "deg",
                        "--particle-start-x": particle.startX,
                        "--particle-start-y": particle.startY,
                        "--particle-mid-x": particle.midX + "px",
                        "--particle-mid-y": particle.midY + "px",
                        "--particle-mid-rotation": particle.midRotation + "deg",
                      } as CSSProperties}
                      data-result-medal-particle-color="yellow"
                    />
                  ))}
                </span>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/**
 * The previous result UI is intentionally kept intact for future reuse while
 * the result flow is being rebuilt screen by screen.
 */
export function LegacyResultView({
  mode,
  results,
  selectedCount,
  chestOpened,
  streakRewardStreak = 0,
  streakRewardPoints = 0,
  locked,
  onRestart,
  onExit,
}: {
  mode: PracticeMode;
  results: QuizResult;
  selectedCount: number | null;
  chestOpened: boolean;
  streakRewardStreak?: number;
  streakRewardPoints?: number;
  locked?: boolean;
  onRestart: () => void;
  onExit: () => void;
}) {
  const t = useT();
  const { locale } = useLocale();
  const { stats } = useProgressStats();
  const { openLeaderboard } = useLeaderboardOverlay();
  const { data: leaderboardData } = useLeaderboardData({ refreshOnMount: true });
  const [openMenu, setOpenMenu] = useState<
    "correct" | "incorrect" | "learned" | null
  >(null);
  const hasTriggeredResult = useRef(false);
  const performance = getQuizPerformanceSummary(
    mode,
    results,
    selectedCount,
    chestOpened,
  );
  const medalRating = useMemo(() => {
    const accuracy = performance.accuracy;
    if (accuracy >= 90) return 5;
    if (accuracy >= 75) return 4;
    if (accuracy >= 60) return 3;
    if (accuracy >= 40) return 2;
    return 1;
  }, [performance.accuracy]);
  const leaderboardStanding = leaderboardData
    ? t("leaderboard.yourStanding", {
        position: formatNumber(locale, leaderboardData.viewer.position),
      })
    : t("leaderboard.positionLoading");
  const rankLabel = getRankLabel(stats.rank, locale);
  const rankAccentColor =
    RANK_ACCENT_COLORS[stats.rank.id as keyof typeof RANK_ACCENT_COLORS] ??
    RANK_ACCENT_COLORS.baslangic;
  const formatResultDisplayText = (text: string) =>
    canUseSuperWater(locale) ? formatSuperWaterText(locale, text) : text;

  useEffect(() => {
    if (hasTriggeredResult.current) return;
    hasTriggeredResult.current = true;

    sendTwaAnalyticsEvent("fd_quiz_completed", {
      params: {
        quiz_mode: mode,
        selected_count: selectedCount ?? 0,
        correct_count: results.correct.length,
        incorrect_count: results.incorrect.length,
        learned_count: results.learned.length,
        accuracy: performance.accuracy,
        chest_opened: chestOpened,
        performance_level: performance.level,
        streak_reward_streak: streakRewardStreak,
        streak_reward_points: streakRewardPoints,
      },
    });
    playSoundEffect("quiz-complete");
    vibrate("result");

    if (performance.level === "high") {
      window.setTimeout(() => {
        playSoundEffect("confetti");
        vibrate("confetti");
      }, 350);
    }
  }, [
    chestOpened,
    mode,
    performance.accuracy,
    performance.level,
    results.correct.length,
    results.incorrect.length,
    results.learned.length,
    selectedCount,
    streakRewardPoints,
    streakRewardStreak,
  ]);

  const menuConfig = {
    correct: { title: t("quiz.resultCorrect"), cards: results.correct, tone: "emerald" as const },
    incorrect: { title: t("quiz.resultIncorrect"), cards: results.incorrect, tone: "rose" as const },
    learned: { title: t("quiz.resultLearned"), cards: results.learned, tone: "amber" as const },
  } as const;
  const resultCards = [
    {
      key: "correct" as const,
      icon: Check,
      label: t("quiz.resultCorrect"),
      count: results.correct.length,
      tone: "emerald" as const,
    },
    {
      key: "incorrect" as const,
      icon: X,
      label: t("quiz.resultIncorrect"),
      count: results.incorrect.length,
      tone: "rose" as const,
    },
    ...(mode === "active"
      ? [
          {
            key: "learned" as const,
            icon: Trophy,
            label: t("quiz.resultLearned"),
            count: results.learned.length,
            tone: "amber" as const,
          },
        ]
      : []),
  ];

  return (
    <div
      data-quiz-result-view
      className="relative mx-auto flex h-full w-full max-w-3xl flex-col items-center justify-center overflow-hidden p-4 sm:p-6 max-lg:p-0"
    >
      <div
        data-quiz-result-panel
        data-testid="quiz-result-panel"
        className="animate-screen-pop relative z-10 flex w-full max-w-md flex-col items-center rounded-2xl border border-border bg-background-card px-4 py-4 text-center shadow-sm sm:px-6 sm:py-6 max-lg:max-w-none max-lg:translate-y-2 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:px-5 max-lg:py-4"
      >
        <div className="flex -translate-y-6 flex-col items-center gap-2.5 max-lg:gap-2 sm:-translate-y-7">
          <button
            type="button"
            onClick={() => {
              openLeaderboard();
            }}
            disabled={locked}
            aria-label={t("leaderboard.title")}
            className="flex -translate-y-3 flex-col items-center gap-1 text-brand transition-opacity disabled:pointer-events-none disabled:opacity-50 sm:-translate-y-4"
          >
            <span
              data-leaderboard-scope
              className={cn("text-sm font-bold text-white sm:text-base", canUseSuperWater(locale) && "font-super-water")}
            >
              {formatResultDisplayText(t("leaderboard.scope"))}
            </span>
            <span
              data-leaderboard-standing
              className={cn(
                "text-[2.6rem] font-bold leading-none text-yellow-400 sm:text-5xl",
                canUseSuperWater(locale) && "font-super-water",
              )}
            >
              {leaderboardData
                ? formatResultDisplayText(leaderboardStanding)
                : <SuperWaterText>{leaderboardStanding}</SuperWaterText>}
            </span>
          </button>
          <div className="relative flex h-36 w-full items-center justify-center sm:h-52">
            <RankIcon
              icon={stats.rank.icon}
              className="relative z-10 size-32 animate-trophy-intro-grow drop-shadow-[0_18px_28px_rgba(0,0,0,0.55)] sm:size-40"
              sizes="(max-width: 640px) 160px, 220px"
            />
          </div>
          <h2
            className={cn(
              "translate-y-2 scale-[1.35] text-2xl font-bold sm:translate-y-3 sm:text-3xl",
              canUseSuperWater(locale) && "font-super-water",
            )}
            style={{
              color: `color-mix(in srgb, ${rankAccentColor} 65%, white)`,
            }}
          >
            {formatResultDisplayText(rankLabel)}
          </h2>
        </div>

        <div
          className="flex w-full translate-y-2 flex-col items-center"
          data-result-lower-section
        >
          <div className="relative flex -translate-y-4 items-center justify-center sm:-translate-y-5">
            <QuizMedalRating
              rating={medalRating}
              className="mt-0.5"
            />
          </div>

          <div
            className={cn(
              "mt-4 flex w-full items-center justify-center gap-2 sm:mt-5",
            )}
          >
            {resultCards.map((card) => (
              <ResultCard
                key={card.key}
                resultKey={card.key}
                icon={card.icon}
                label={card.label}
                count={card.count}
                disabled={locked || card.count === 0}
                onClick={() => setOpenMenu(card.key)}
              />
            ))}
          </div>

          <div className="mt-5 flex w-full items-center justify-center gap-5 sm:mt-6">
            <ImageActionButton
              imageSrc={RESULT_BUTTON_IMAGES.leaderboard}
              imageSizes="56px"
              disabled={locked}
              onClick={() => {
                openLeaderboard();
              }}
              aria-label={t("leaderboard.title")}
              data-result-action="leaderboard"
              className="size-14"
            >
            </ImageActionButton>
            <ImageActionButton
              imageSrc={RESULT_BUTTON_IMAGES.play}
              imageSizes="80px"
              disabled={locked}
              onClick={onRestart}
              aria-label={t("quiz.restart")}
              data-result-action="play"
              className="size-20"
            >
            </ImageActionButton>
            <ImageActionButton
              imageSrc={RESULT_BUTTON_IMAGES.menu}
              imageSizes="56px"
              disabled={locked}
              onClick={onExit}
              aria-label={t("quiz.exit")}
              data-result-action="menu"
              className="size-14"
            >
            </ImageActionButton>
          </div>
        </div>
      </div>

      {openMenu ? (
        <ResultMenu
          title={menuConfig[openMenu].title}
          cards={menuConfig[openMenu].cards}
          tone={menuConfig[openMenu].tone}
          onClose={() => setOpenMenu(null)}
        />
      ) : null}
    </div>
  );
}

function ResultCard({
  resultKey,
  icon: Icon,
  label,
  count,
  disabled,
  onClick,
  nonInteractive = false,
}: {
  resultKey: "correct" | "incorrect" | "learned";
  icon: typeof CheckCircle2;
  label: string;
  count: number;
  disabled?: boolean;
  onClick?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  nonInteractive?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      data-result-card={resultKey}
      className={cn(
        "flex aspect-[778/700] w-[98px] shrink-0 flex-col items-center justify-center rounded-2xl border-2 bg-transparent p-2 text-center transition-[filter,opacity] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:p-3",
        RESULT_CARD_TONES[resultKey],
        nonInteractive
          ? "cursor-default"
          : disabled
          ? "cursor-not-allowed opacity-60"
          : "cursor-pointer hover:brightness-105 active:brightness-95",
      )}
    >
      {resultKey === "learned" ? (
        <span
          className="mx-auto size-8 shrink-0 bg-[#fbbf24] sm:size-9"
          style={{
            maskImage: 'url("/quiz/result-learned-trophy.webp")',
            WebkitMaskImage: 'url("/quiz/result-learned-trophy.webp")',
            maskPosition: "center",
            WebkitMaskPosition: "center",
            maskRepeat: "no-repeat",
            WebkitMaskRepeat: "no-repeat",
            maskSize: "contain",
            WebkitMaskSize: "contain",
          }}
          aria-hidden="true"
        />
      ) : (
        <Icon
          className="mx-auto size-8 shrink-0 stroke-[3.5] text-current sm:size-9"
          strokeWidth={3.5}
          aria-hidden="true"
        />
      )}
      <p className="mt-1 text-2xl font-bold text-current sm:text-3xl">{count}</p>
    </button>
  );
}

function createQuizSessionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function getQuizPerformanceSummary(
  mode: PracticeMode,
  results: QuizResult,
  selectedCount: number | null,
  chestOpened: boolean,
): QuizPerformanceSummary {
  const bonusCorrect = results.bonusCorrect ?? 0;
  const bonusIncorrect = results.bonusIncorrect ?? 0;
  const totalAnswered = results.correct.length + results.incorrect.length + bonusCorrect + bonusIncorrect;
  const accuracy =
    totalAnswered > 0
      ? Math.round(((results.correct.length + bonusCorrect) / totalAnswered) * 100)
      : 0;
  const previewPair =
    mode === "active" && selectedCount
      ? getChestPreviewPairForCount(selectedCount)
      : undefined;
  const chestUnlocked = accuracy >= 70 && Boolean(previewPair) && !chestOpened;

  if (accuracy >= 90) {
    return {
      accuracy,
      chestUnlocked,
      icon: Trophy,
      level: "high",
      messageKeys: QUIZ_RESULT_MESSAGE_KEYS.high,
      ringClassName: "border-amber-200 bg-amber-50",
      textClassName: "text-amber-700",
    };
  }

  if (accuracy >= 70) {
    return {
      accuracy,
      chestUnlocked,
      icon: Medal,
      level: "mediumHigh",
      messageKeys: QUIZ_RESULT_MESSAGE_KEYS.mediumHigh,
      ringClassName: "border-sky-200 bg-sky-50",
      textClassName: "text-sky-700",
    };
  }

  if (accuracy >= 50) {
    return {
      accuracy,
      chestUnlocked: false,
      icon: Star,
      level: "mediumLow",
      messageKeys: QUIZ_RESULT_MESSAGE_KEYS.mediumLow,
      ringClassName: "border-emerald-200 bg-emerald-50",
      textClassName: "text-emerald-700",
    };
  }

  return {
    accuracy,
    chestUnlocked: false,
    icon: XCircle,
    level: "low",
    messageKeys: QUIZ_RESULT_MESSAGE_KEYS.low,
    ringClassName: "border-rose-200 bg-rose-50",
    textClassName: "text-rose-700",
  };
}

function ResultMenu({
  title,
  cards,
  tone,
  onClose,
}: {
  title: string;
  cards: readonly VocabularyCard[];
  tone: "emerald" | "rose" | "amber";
  onClose: () => void;
}) {
  const t = useT();
  const toneClassName = {
    emerald: "bg-emerald-500",
    rose: "bg-rose-500",
    amber: "bg-amber-500",
  } as const;

  return createPortal(
    <div
      className="animate-screen-pop fixed inset-0 z-[300] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm max-lg:bg-background max-lg:p-0 max-lg:backdrop-blur-none"
      data-result-menu
      data-tap-vibration="firm"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[80vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-background-card shadow-2xl max-lg:h-full max-lg:max-h-none max-lg:rounded-none max-lg:border-0"
        data-result-menu-panel
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-1/2 -z-10 h-3 -translate-y-1/2 bg-black dark:bg-white"
          aria-hidden="true"
        />
        <div
          className={cn(
            "flex shrink-0 items-center justify-between border-b border-white/20 p-4 text-white",
            toneClassName[tone],
          )}
          data-result-menu-header
        >
          <h3 className="text-lg font-semibold text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex size-9 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15 hover:text-white"
            aria-label={t("common.close")}
            data-mobile-back-close
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div
          className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain p-4"
          data-result-menu-scroll
        >
          {cards.length === 0 ? (
            <p className="py-8 text-center text-sm text-foreground-secondary">
              No cards
            </p>
          ) : (
            <div className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {cards.map((card) => (
                <VocabularyCardView
                  key={card.id}
                  card={card}
                  owned
                  className="h-full min-h-[320px] w-full"
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
