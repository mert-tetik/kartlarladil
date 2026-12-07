import { useEffect, useRef } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { VOCABULARY_CARDS } from "@/data/cards";
import { getPrimaryCardTranslation } from "@/features/cards/card-localization";
import { AuthSessionProvider } from "@/features/auth/auth-client";
import { useInventoryStore } from "@/features/inventory/inventory-store";
import { useLocalCardStudyStore } from "@/features/inventory/local-card-study";
import { SubscriptionProvider } from "@/features/subscriptions/subscription-client";
import { EMPTY_PROGRESS_STATS, getNextRankProgress } from "@/features/progress/progress-stats";
import { CelebrationView, LegacyResultView, MobileQuizFeedback, QuizStation, ResultFlowView, ResultView } from "@/features/quiz/components/quiz-station";
import { QuizMedalRating } from "@/features/quiz/components/quiz-medal-rating";
import { LocaleProvider } from "@/i18n/locale-provider";
import { playSoundEffect } from "@/lib/sound-effects";
import { vibrate } from "@/lib/vibration";
import { QUIZ_BUTTON_FEEDBACK_DURATION_MS } from "@/features/quiz/quiz-answer-feedback-timing";
import { sendTwaAnalyticsEvent } from "@/lib/twa-analytics";
import { LOCALE_COOKIE_NAME } from "@/i18n/config";
import { awardQuizResultPoints } from "@/features/quiz/actions";
import { formatSuperWaterText } from "@/lib/super-water";
import { clearQuizPoolCache } from "@/features/quiz/quiz-pool-preparation";
import {
  getMobileNavbarBackOverride,
  requestMobileNavbarBack,
} from "@/components/mobile-navbar-back";
import type { AuthShellUser } from "@/features/auth/auth-types";
import type { InventoryCard, LanguageCode, LocaleCode, ProgressStats, UserEntitlements } from "@/types/domain";
import type { NormalQuizItem } from "@/features/quiz/components/quiz-station";
import type { QuizPresentationMode } from "@/features/quiz/quiz-presentation-mode";

const progressStatsMock = vi.hoisted(() => ({
  stats: null as ProgressStats | null,
  refreshStats: vi.fn(async () => undefined),
}));

const claimQuizResultMedalsMock = vi.hoisted(() => vi.fn());
const requestGooglePlayReviewMock = vi.hoisted(() => vi.fn());
const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));

const leaderboardOverlayMock = vi.hoisted(() => ({
  openLeaderboard: vi.fn(),
}));

const quizCountSelectionTestState = vi.hoisted(() => ({
  autoSelectCount: null as number | null,
}));

const quizSubscriptionTestState = vi.hoisted(() => {
  let entitlements: unknown = null;
  let updateProviderEntitlements: ((next: unknown) => void) | null = null;
  const openSubscriptionDetails = vi.fn((
    _selection: unknown,
    _options?: { onPurchaseSuccess?: () => void | Promise<void> },
  ) => undefined);
  const refreshEntitlements = vi.fn(async () => entitlements);

  return {
    getEntitlements: () => entitlements,
    registerProvider: (update: (next: unknown) => void) => {
      updateProviderEntitlements = update;
    },
    unregisterProvider: (update: (next: unknown) => void) => {
      if (updateProviderEntitlements === update) updateProviderEntitlements = null;
    },
    setEntitlements: (next: unknown) => {
      entitlements = next;
      updateProviderEntitlements?.(next);
    },
    openSubscriptionDetails,
    refreshEntitlements,
    reset: () => {
      entitlements = null;
      updateProviderEntitlements = null;
      openSubscriptionDetails.mockReset();
      refreshEntitlements.mockReset();
      refreshEntitlements.mockImplementation(async () => entitlements);
    },
  };
});

let restoreRecordAnswerAction: (() => void) | null = null;

const mathRandomSpy = vi.spyOn(Math, "random");

beforeEach(() => {
  clearQuizPoolCache();
  window.localStorage.clear();
  useLocalCardStudyStore.setState({ cards: {}, learnedReviewIntroSeen: false });
  document.cookie = `${LOCALE_COOKIE_NAME}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  mathRandomSpy.mockReset();
  mathRandomSpy.mockReturnValue(0.75);
  routerMock.push.mockReset();
  routerMock.replace.mockReset();
  routerMock.refresh.mockReset();
  leaderboardOverlayMock.openLeaderboard.mockReset();
  progressStatsMock.stats = null;
  progressStatsMock.refreshStats.mockReset();
  progressStatsMock.refreshStats.mockResolvedValue(undefined);
  claimQuizResultMedalsMock.mockReset();
  requestGooglePlayReviewMock.mockReset();
  quizCountSelectionTestState.autoSelectCount = null;
  quizSubscriptionTestState.reset();
});

afterAll(() => {
  mathRandomSpy.mockRestore();
});

afterEach(() => {
  restoreRecordAnswerAction?.();
  restoreRecordAnswerAction = null;
  vi.useRealTimers();
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/learn",
  useRouter: () => routerMock,
}));

vi.mock("@/features/inventory/cloud-actions", () => ({
  addCloudInventoryCardAction: vi.fn(),
  listCloudInventoryAction: vi.fn(),
  migrateLocalInventoryToCloudAction: vi.fn(),
  recordCloudPracticeAttemptAction: vi.fn(),
  resetCloudInventoryAction: vi.fn(),
}));

vi.mock("@/features/subscriptions/subscription-client", async () => {
  const React = await import("react");
  type MockSubscriptionContextValue = {
    entitlements: unknown;
    isLoading: boolean;
    error: null;
    refreshEntitlements: () => Promise<unknown>;
    applyVerifiedEntitlements: (next: unknown) => void;
    openSubscriptionDetails: typeof quizSubscriptionTestState.openSubscriptionDetails;
  };
  const SubscriptionContext = React.createContext<MockSubscriptionContextValue | null>(null);

  function MockSubscriptionProvider({ children }: { children: import("react").ReactNode }) {
    const [entitlements, setEntitlements] = React.useState<unknown>(
      quizSubscriptionTestState.getEntitlements(),
    );

    React.useEffect(() => {
      quizSubscriptionTestState.registerProvider(setEntitlements);
      return () => quizSubscriptionTestState.unregisterProvider(setEntitlements);
    }, []);

    const value = React.useMemo(() => ({
      entitlements,
      isLoading: false,
      error: null,
      refreshEntitlements: quizSubscriptionTestState.refreshEntitlements,
      applyVerifiedEntitlements: quizSubscriptionTestState.setEntitlements,
      openSubscriptionDetails: quizSubscriptionTestState.openSubscriptionDetails,
    }), [entitlements]);

    return React.createElement(SubscriptionContext.Provider, { value }, children);
  }

  return {
    SubscriptionProvider: MockSubscriptionProvider,
    useSubscription: () => React.useContext(SubscriptionContext) ?? {
      entitlements: quizSubscriptionTestState.getEntitlements(),
      isLoading: false,
      error: null,
      refreshEntitlements: quizSubscriptionTestState.refreshEntitlements,
      applyVerifiedEntitlements: quizSubscriptionTestState.setEntitlements,
      openSubscriptionDetails: quizSubscriptionTestState.openSubscriptionDetails,
    },
  };
});

vi.mock("@/features/quiz/actions", () => ({
  awardChestPoints: vi.fn(async () => ({ success: true, points: 20 })),
  awardQuizStreakPoints: vi.fn(async () => ({ success: true, awarded: true, points: 50, streak: 5 })),
  awardQuizResultPoints: vi.fn(async () => ({ success: true, awarded: true, points: 5 })),
  awardQuizPerformancePoints: vi.fn(async () => ({
    success: true,
    awarded: true,
    rewards: { accuracyPoints: 35, timePoints: 35, correctPoints: 50, learnedPoints: 20 },
    totalPoints: 140,
  })),
  awardQuizBonusPoints: vi.fn(async () => ({ success: true, awarded: true, points: 50 })),
  claimQuizResultMedals: (...args: unknown[]) => claimQuizResultMedalsMock(...args),
}));

vi.mock("@/data/card-definitions.generated", () => ({
  CARD_DEFINITIONS: {
    "en:A1:word:about:adverb": { tr: "Bir konu hakkında veya yaklaşık olarak." },
    "en:A1:word:above:adverb": { tr: "Daha yüksek bir yerde veya konumda." },
    "en:A1:word:across:adverb": { tr: "Bir taraftan diğer tarafa geçerek." },
    "en:A1:word:action:noun": { tr: "Bir şeyi yapmak için gerçekleştirilen hareket." },
  },
}));

vi.mock("@/lib/sound-effects", () => ({
  playSoundEffect: vi.fn(),
  preloadSoundEffects: vi.fn(),
}));

vi.mock("@/lib/vibration", () => ({
  vibrate: vi.fn(),
}));

vi.mock("@/lib/twa-analytics", () => ({
  sendTwaAnalyticsEvent: vi.fn(),
  requestGooglePlayReview: requestGooglePlayReviewMock,
  trackTwaQualityActivation: vi.fn(),
  setTwaAnalyticsUserId: vi.fn(),
}));

vi.mock("@/features/progress/progress-client", () => ({
  useProgressStats: () => ({
    refreshStats: progressStatsMock.refreshStats,
    stats: progressStatsMock.stats ?? EMPTY_PROGRESS_STATS,
  }),
}));

vi.mock("@/features/leaderboard/use-leaderboard", () => ({
  useLeaderboardData: () => ({
    data: {
      mode: "points",
      viewer: {
        userId: "user-1",
        position: 20,
        pointsPosition: 20,
        streakPosition: 1,
        medalsPosition: 1,
        displayName: "Test User",
        totalPoints: 0,
        streak: 0,
        medals: 0,
        leaderboardVisible: true,
      },
      entries: [],
      canViewLeaderboard: true,
    },
    loading: false,
    error: "",
    refresh: vi.fn(),
  }),
}));

vi.mock("@/features/leaderboard/components/leaderboard-overlay-provider", () => ({
  useLeaderboardOverlay: () => leaderboardOverlayMock,
}));

vi.mock("@/features/quiz/components/quiz-start-splash", () => ({
  QuizStartSplash: ({ onComplete }: { onComplete: () => void }) => {
    useEffect(() => {
      onComplete();
    }, [onComplete]);
    return null;
  },
}));

vi.mock("@/features/quiz/components/quiz-count-selection", async () => {
  const actual = await vi.importActual<
    typeof import("@/features/quiz/components/quiz-count-selection")
  >("@/features/quiz/components/quiz-count-selection");

  return {
    ...actual,
    QuizCountSelection: (
      props: Parameters<typeof actual.QuizCountSelection>[0],
    ) => {
      const didAutoSelect = useRef(false);
      const autoSelectCount = quizCountSelectionTestState.autoSelectCount;

      useEffect(() => {
        if (autoSelectCount === null || didAutoSelect.current) return;
        didAutoSelect.current = true;
        props.onSelect(autoSelectCount);
      }, [autoSelectCount, props.onSelect]);

      if (autoSelectCount !== null) {
        return <div data-quiz-count-selection />;
      }
      return <actual.QuizCountSelection {...props} />;
    },
  };
});

vi.mock("@/features/quiz/components/quiz-streak-celebration-view", () => ({
  QuizStreakCelebrationView: ({ streak }: { streak: number }) => (
    <div data-streak-celebration-view data-streak-count={streak}>
      {streak}
    </div>
  ),
}));

const testUser: AuthShellUser = {
  id: "user-1",
  email: "test@example.com",
  profile: {
    displayName: "Test User",
    preferredLanguageCode: "en",
    preferredUiLocale: "tr",
    preferredTier: "A1",
    onboardingCompleted: true,
    aiPracticePoints: 0,
    chestPoints: 0,
    streakPoints: 0,
  },
};

const testCard = VOCABULARY_CARDS.find((card) => card.language === "en" && card.tier === "A1")!;
const germanCard = VOCABULARY_CARDS.find((card) => card.language === "de" && card.tier === "A1")!;
const correctAnswer = getPrimaryCardTranslation(testCard, "tr");

const inventoryCard: InventoryCard = {
  cardId: testCard.id,
  status: "active",
  correctCount: 0,
  addedAt: "2026-06-09T00:00:00.000Z",
};

const learnedCardCandidate = VOCABULARY_CARDS.find(
  (card) => card.language === "en" && card.tier === "A1" && card.id !== testCard.id,
);
if (!learnedCardCandidate) {
  throw new Error("No learned card candidate found for quiz tests");
}

const additionalActiveCard = VOCABULARY_CARDS.find(
  (card) =>
    card.language === "en" &&
    card.tier === "A1" &&
    card.id !== testCard.id &&
    card.id !== learnedCardCandidate.id,
);
if (!additionalActiveCard) {
  throw new Error("No additional active card candidate found for quiz tests");
}

const learnedInventoryCard: InventoryCard = {
  cardId: learnedCardCandidate.id,
  status: "learned",
  correctCount: 4,
  addedAt: "2026-06-09T00:00:00.000Z",
  learnedAt: "2026-06-09T01:00:00.000Z",
};

describe("MobileQuizFeedback", () => {
  it("keeps the wrong-answer continue button visible and enabled immediately", () => {
    const onNext = vi.fn();
    render(
      <LocaleProvider initialLocale="en">
        <MobileQuizFeedback
          isOpen={true}
          isCorrect={false}
          correctAnswer="apple"
          showNextButton={false}
          onNext={onNext}
        />
      </LocaleProvider>,
    );

    const button = screen.getByRole("button", { name: "Continue" });
    expect(button).toBeVisible();
    expect(button).toBeEnabled();

    fireEvent.click(button);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("keeps the previous content while closing so the next card does not flash the old color", () => {
    const onNext = vi.fn();
    const { rerender, container } = render(
      <LocaleProvider initialLocale="en">
        <MobileQuizFeedback isOpen={true} isCorrect={false} correctAnswer="apple" onNext={onNext} />
      </LocaleProvider>,
    );

    const bar = container.querySelector("[data-quiz-mobile-feedback] > div");
    expect(bar).toHaveClass("bg-rose-500");
    expect(screen.getByText(/apple/i)).toBeInTheDocument();
    expect(container.querySelector("[data-quiz-feedback-mascot-layer]")).toBeNull();

    // Simulate the next card starting to open while the sheet is still closing.
    rerender(
      <LocaleProvider initialLocale="en">
        <MobileQuizFeedback isOpen={false} isCorrect={true} correctAnswer="banana" onNext={onNext} />
      </LocaleProvider>,
    );

    // The snapshot from the previous open state should still be rendered.
    expect(bar).toHaveClass("bg-rose-500");
    expect(screen.getByText(/apple/i)).toBeInTheDocument();

    // Once the sheet opens again it should reflect the new answer.
    rerender(
      <LocaleProvider initialLocale="en">
        <MobileQuizFeedback isOpen={true} isCorrect={true} correctAnswer="banana" onNext={onNext} />
      </LocaleProvider>,
    );

    const newBar = container.querySelector("[data-quiz-mobile-feedback] > div");
    expect(newBar).toHaveClass("bg-emerald-500");
    expect(container.querySelector("[data-quiz-feedback-status-icon]")).toBeInTheDocument();
    expect(screen.queryByText(/apple/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Congratulations!/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
  });
});

describe("ResultView star rating", () => {
  function renderResultView(correctCount: number, incorrectCount: number, learnedCount = 0) {
    const correctCards = VOCABULARY_CARDS.slice(0, correctCount);
    const incorrectCards = VOCABULARY_CARDS.slice(correctCount, correctCount + incorrectCount);
    const learnedCards = VOCABULARY_CARDS.slice(
      correctCount + incorrectCount,
      correctCount + incorrectCount + learnedCount,
    );

    render(
      <LocaleProvider initialLocale="tr">
        <LegacyResultView
          mode="active"
          results={{ correct: correctCards, incorrect: incorrectCards, learned: learnedCards }}
          selectedCount={10}
          chestOpened={false}
          onRestart={vi.fn()}
          onExit={vi.fn()}
        />
      </LocaleProvider>,
    );
  }

  it("shows 5 medals for 100% accuracy", () => {
    renderResultView(10, 0);
    expect(document.querySelector('[data-quiz-medal-rating-value="5"]')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-quiz-medal="filled"]')).toHaveLength(5);
  });

  it("shows 4 medals for 80% accuracy", () => {
    renderResultView(8, 2);
    expect(document.querySelector('[data-quiz-medal-rating-value="4"]')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-quiz-medal="filled"]')).toHaveLength(4);
    expect(document.querySelectorAll('[data-quiz-medal="empty"]')).toHaveLength(1);
  });

  it("shows 3 medals for 70% accuracy", () => {
    renderResultView(7, 3);
    expect(document.querySelector('[data-quiz-medal-rating-value="3"]')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-quiz-medal="filled"]')).toHaveLength(3);
  });

  it("shows 2 medals for 50% accuracy", () => {
    renderResultView(5, 5);
    expect(document.querySelector('[data-quiz-medal-rating-value="2"]')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-quiz-medal="filled"]')).toHaveLength(2);
  });

  it("shows 1 filled star for 0% accuracy", () => {
    renderResultView(0, 5);
    expect(document.querySelector('[data-quiz-medal-rating-value="1"]')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-quiz-medal="filled"]')).toHaveLength(1);
  });

  it("keeps streak reward details out of the practice result", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <LegacyResultView
          mode="active"
          results={{ correct: VOCABULARY_CARDS.slice(0, 8), incorrect: VOCABULARY_CARDS.slice(8, 10), learned: [] }}
          selectedCount={10}
          chestOpened={false}
          streakRewardStreak={10}
          streakRewardPoints={100}
          onRestart={vi.fn()}
          onExit={vi.fn()}
        />
      </LocaleProvider>,
    );

    expect(screen.queryByText("10x streak! +100 points")).not.toBeInTheDocument();
  });

  it("does not display or award points on the result screen", async () => {
    vi.clearAllMocks();

    renderResultView(10, 0);

    await act(async () => {
      await Promise.resolve();
    });

    expect(document.querySelector("[data-result-score-display]")).not.toBeInTheDocument();
    expect(document.querySelector("[data-reward-gem-hud]")).not.toBeInTheDocument();
    expect(document.querySelectorAll("[data-result-score-flight]")).toHaveLength(0);
    expect(awardQuizResultPoints).not.toHaveBeenCalled();
    expect(playSoundEffect).not.toHaveBeenCalledWith("points");
    expect(vibrate).not.toHaveBeenCalledWith("tap");
  });

  it("keeps result action icons large, thick, and fills the learned icon", () => {
    renderResultView(8, 2, 1);

    const correctIcon = document.querySelector('[data-result-card="correct"] svg');
    const incorrectIcon = document.querySelector('[data-result-card="incorrect"] svg');
    const learnedIcon = document.querySelector<HTMLElement>(
      '[data-result-card="learned"] [aria-hidden="true"]',
    );

    expect(correctIcon).toHaveClass("size-8", "stroke-[3.5]");
    expect(incorrectIcon).toHaveClass("size-8", "stroke-[3.5]");
    expect(learnedIcon).toHaveClass("size-8", "bg-[#fbbf24]");
    expect(learnedIcon?.style.maskImage).toContain("/quiz/result-learned-trophy.webp");
  });

  it("uses the result tone on the menu close bar", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={testUser}>
          <LegacyResultView
            mode="active"
            results={{
              correct: VOCABULARY_CARDS.slice(0, 8),
              incorrect: VOCABULARY_CARDS.slice(8, 10),
              learned: VOCABULARY_CARDS.slice(10, 11),
            }}
            selectedCount={10}
            chestOpened={false}
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    fireEvent.click(document.querySelector('[data-result-card="correct"]')!);

    expect(document.querySelector("[data-result-menu-accent]")).not.toBeInTheDocument();
    expect(document.querySelector("[data-result-menu-header]")).toHaveClass("bg-emerald-500");
  });

  it("shows the leaderboard standing and worldwide label in the result header", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <LegacyResultView
          mode="active"
          results={{ correct: VOCABULARY_CARDS.slice(0, 8), incorrect: VOCABULARY_CARDS.slice(8, 10), learned: [] }}
          selectedCount={10}
          chestOpened={false}
          onRestart={vi.fn()}
          onExit={vi.fn()}
        />
      </LocaleProvider>,
    );

    expect(screen.getByText("20. siradasin!")).toBeInTheDocument();
    expect(screen.getByText("Dünya üzerinde")).toBeInTheDocument();

    const scope = document.querySelector("[data-leaderboard-scope]");
    const standing = document.querySelector("[data-leaderboard-standing]");
    expect(scope).toBeInTheDocument();
    expect(standing).toBeInTheDocument();
    expect(scope!.compareDocumentPosition(standing!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("opens the leaderboard overlay from the standing without navigating", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <LegacyResultView
          mode="active"
          results={{ correct: VOCABULARY_CARDS.slice(0, 8), incorrect: VOCABULARY_CARDS.slice(8, 10), learned: [] }}
          selectedCount={10}
          chestOpened={false}
          onRestart={vi.fn()}
          onExit={vi.fn()}
        />
      </LocaleProvider>,
    );

    fireEvent.click(document.querySelector("[data-leaderboard-standing]")!);

    expect(leaderboardOverlayMock.openLeaderboard).toHaveBeenCalledTimes(1);
    expect(routerMock.push).not.toHaveBeenCalledWith("/leaderboard");
  });

  it("renders only the foreground rank artwork in the result", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <LegacyResultView
          mode="active"
          results={{ correct: VOCABULARY_CARDS.slice(0, 8), incorrect: VOCABULARY_CARDS.slice(8, 10), learned: [] }}
          selectedCount={10}
          chestOpened={false}
          onRestart={vi.fn()}
          onExit={vi.fn()}
        />
      </LocaleProvider>,
    );

    const rankImages = Array.from(document.querySelectorAll("[data-quiz-result-view] img"))
      .filter((image) => image.getAttribute("src")?.includes("/ranks/"));

    expect(rankImages).toHaveLength(1);
  });

  it("sends the quiz completed analytics event with summary params", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <LegacyResultView
          mode="active"
          results={{ correct: VOCABULARY_CARDS.slice(0, 8), incorrect: VOCABULARY_CARDS.slice(8, 10), learned: VOCABULARY_CARDS.slice(10, 12) }}
          selectedCount={10}
          chestOpened={true}
          streakRewardStreak={10}
          streakRewardPoints={100}
          onRestart={vi.fn()}
          onExit={vi.fn()}
        />
      </LocaleProvider>,
    );

    expect(sendTwaAnalyticsEvent).toHaveBeenCalledWith("fd_quiz_completed", {
      params: {
        quiz_mode: "active",
        selected_count: 10,
        correct_count: 8,
        incorrect_count: 2,
        learned_count: 2,
        accuracy: 80,
        chest_opened: true,
        performance_level: "mediumHigh",
        streak_reward_streak: 10,
        streak_reward_points: 100,
      },
    });
  });
});

describe("ResultView medal stages", () => {
  it("keeps the existing achievement message visible while result synchronization is pending", () => {
    vi.useFakeTimers();
    const learnedCard = VOCABULARY_CARDS.find((card) => card.language === "en" && card.tier === "A1")!;

    render(
      <LocaleProvider initialLocale="en">
        <AuthSessionProvider user={null}>
          <ResultFlowView
            mode="active"
            selectedLanguage="en"
            results={{ correct: [learnedCard], incorrect: [], learned: [learnedCard] }}
            selectedCount={1}
            chestOpened={false}
            locked
            showResultMessage
            learnedCards={[learnedCard]}
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    expect(document.querySelector("[data-quiz-result-flow]")).toBeInTheDocument();
    expect(document.querySelector("[data-quiz-result-message-view]")).toBeVisible();
    act(() => vi.advanceTimersByTime(16));

    const continueButton = document.querySelector<HTMLButtonElement>("[data-quiz-result-message-continue]");
    expect(continueButton).toBeEnabled();
    fireEvent.click(continueButton!);
    act(() => vi.advanceTimersByTime(360));

    expect(document.querySelector("[data-quiz-result-main-layer]")).toBeInTheDocument();
    expect(document.querySelector("[data-quiz-result-view]")).toBeInTheDocument();
  });

  it("completes the sequential medal reveal after all medals settle", () => {
    vi.useFakeTimers();
    const onRevealComplete = vi.fn();

    render(
      <LocaleProvider initialLocale="en">
        <QuizMedalRating rating={3} sequentialReveal onRevealComplete={onRevealComplete} />
      </LocaleProvider>,
    );

    act(() => {
      vi.advanceTimersByTime(3_000);
    });

    expect(onRevealComplete).toHaveBeenCalledWith(false);
  });

  function mockMedalGeometry() {
    const rect = {
      x: 100,
      y: 100,
      left: 100,
      top: 100,
      right: 200,
      bottom: 200,
      width: 100,
      height: 100,
      toJSON: () => ({}),
    } as DOMRect;

    return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(rect);
  }

  async function advancePastDeckAdditionAndLeaderboard() {
    for (let step = 0; step < 5; step += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });

      const missionScreen = document.querySelector<HTMLElement>("[data-quiz-mission-rewards]");
      const missionContinue = document.querySelector<HTMLButtonElement>("[data-quiz-mission-rewards-continue]");
      if (missionScreen?.dataset.transitionState !== "hidden" && missionContinue) {
        vi.mocked(playSoundEffect).mockClear();
        vi.mocked(vibrate).mockClear();
        fireEvent.click(missionContinue);
        expect(playSoundEffect).toHaveBeenCalledExactlyOnceWith(
          "result-action-press",
          expect.objectContaining({ playbackRate: expect.any(Number) }),
        );
        expect(vibrate).toHaveBeenCalledExactlyOnceWith("firm-tap");
        continue;
      }

      const deckContinue = document.querySelector<HTMLButtonElement>("[data-quiz-deck-card-addition-continue]");
      if (deckContinue && !deckContinue.disabled) {
        fireEvent.click(deckContinue);
        expect(document.querySelector("[data-quiz-leaderboard-progress]")).not.toBeInTheDocument();
        continue;
      }

      if (document.querySelector("[data-quiz-leaderboard-progress]")) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(2_000);
        });
      }

      if (document.querySelector("[data-quiz-continuation-motivation]")) return;
    }
    throw new Error(`Quiz end flow did not reach motivation: ${[
      "[data-quiz-mission-rewards]",
      "[data-quiz-deck-card-addition]",
      "[data-quiz-leaderboard-progress]",
      "[data-quiz-continuation-motivation]",
    ].map((selector) => `${selector}=${Boolean(document.querySelector(selector))}`).join(", ")}`);
  }

  it("shows five medals when the quiz-flow test mode reaches the result screen", () => {
    vi.useFakeTimers();

    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={null}>
          <ResultFlowView
            mode="active"
            selectedLanguage="en"
            results={{
              correct: [],
              incorrect: VOCABULARY_CARDS.slice(0, 1),
              learned: [],
            }}
            selectedCount={1}
            chestOpened={false}
            quizFlowTest
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    act(() => {
      vi.advanceTimersByTime(360);
    });

    expect(document.querySelector('[data-quiz-medal-rating-value="5"]')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-quiz-medal="filled"]')).toHaveLength(5);
  });

  it("keeps the summary and medal collection screens separate", () => {
    vi.useFakeTimers();

    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={null}>
          <ResultView
            mode="active"
            results={{
              correct: VOCABULARY_CARDS.slice(0, 7),
              incorrect: VOCABULARY_CARDS.slice(7, 10),
              learned: [],
            }}
            selectedCount={10}
            chestOpened={false}
            earnedPoints={85}
            onContinue={vi.fn()}
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    expect(document.querySelector('[data-quiz-result-stage="summary"]')).toBeInTheDocument();
    expect(document.querySelector("[data-result-summary-metrics]")).toBeInTheDocument();
    expect(document.querySelector('[data-result-stat="points"]')).toHaveTextContent("85");
    expect(document.querySelector("[data-result-earned-medals]")).not.toBeInTheDocument();
    expect(document.querySelector("[data-main-medals-display]")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));

    expect(document.querySelector('[data-quiz-result-stage="summary"]')).toBeInTheDocument();
    expect(document.querySelector("[data-result-summary-metrics]")).toBeInTheDocument();
    expect(document.querySelector("[data-result-summary-box]")).toHaveClass("quiz-flow-exit-left");

    act(() => {
      vi.advanceTimersByTime(360);
    });

    expect(document.querySelector('[data-quiz-result-stage="medals"]')).toBeInTheDocument();
    expect(document.querySelector("[data-result-summary-box]")).toHaveClass("quiz-flow-enter-right");
    expect(document.querySelector("[data-result-summary-metrics]")).not.toBeInTheDocument();
    expect(document.querySelector("[data-result-medal-content]")).toBeInTheDocument();
    expect(document.querySelector("[data-result-earned-medals]")).toBeInTheDocument();
    expect(document.querySelector("[data-main-medals-display]")).toBeInTheDocument();
    const hiddenClaimButton = document.querySelector('[data-result-claim-medals="true"]');
    expect(hiddenClaimButton).toBeInTheDocument();
    expect(hiddenClaimButton).toHaveClass("opacity-0");
    expect(hiddenClaimButton).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(2500);
    });

    expect(screen.getByRole("button", { name: "Madalyaları al" })).toHaveClass(
      "text-white",
      "font-super-water",
    );
  });

  it("waits for the multi-tap window before opening a result card during screen entry", () => {
    vi.useFakeTimers();

    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={null}>
          <ResultView
            mode="active"
            results={{
              correct: VOCABULARY_CARDS.slice(0, 7),
              incorrect: VOCABULARY_CARDS.slice(7, 10),
              learned: VOCABULARY_CARDS.slice(10, 11),
            }}
            selectedCount={10}
            chestOpened={false}
            earnedPoints={85}
            onContinue={vi.fn()}
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    const correctCard = document.querySelector<HTMLButtonElement>('[data-result-card="correct"]');
    expect(correctCard).toBeEnabled();

    fireEvent.click(correctCard!, { detail: 1 });
    expect(document.querySelector("[data-result-menu]")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(501);
    });
    expect(document.querySelector("[data-result-menu]")).toBeInTheDocument();
  });

  it("cancels result-card actions on multi-tap and restores immediate taps after 2 seconds", () => {
    vi.useFakeTimers();

    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={null}>
          <ResultView
            mode="active"
            results={{
              correct: VOCABULARY_CARDS.slice(0, 7),
              incorrect: VOCABULARY_CARDS.slice(7, 10),
              learned: VOCABULARY_CARDS.slice(10, 11),
            }}
            selectedCount={10}
            chestOpened={false}
            earnedPoints={85}
            onContinue={vi.fn()}
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    const correctCard = document.querySelector<HTMLButtonElement>('[data-result-card="correct"]')!;
    fireEvent.click(correctCard, { detail: 1 });
    fireEvent.click(correctCard, { detail: 2 });
    act(() => {
      vi.advanceTimersByTime(501);
    });
    expect(document.querySelector("[data-result-menu]")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1_500);
    });
    fireEvent.click(correctCard, { detail: 1 });
    expect(document.querySelector("[data-result-menu]")).toBeInTheDocument();
  });

  it("keeps the medal stage open when scatter geometry is not measurable yet", () => {
    vi.useFakeTimers();
    const onContinue = vi.fn();

    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={null}>
          <ResultView
            mode="active"
            results={{
              correct: VOCABULARY_CARDS.slice(0, 7),
              incorrect: VOCABULARY_CARDS.slice(7, 10),
              learned: [],
            }}
            selectedCount={10}
            chestOpened={false}
            onContinue={onContinue}
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    act(() => {
      vi.advanceTimersByTime(360);
    });
    act(() => {
      vi.advanceTimersByTime(2500);
    });

    fireEvent.click(screen.getByRole("button", { name: "Madalyaları al" }));
    act(() => {
      vi.advanceTimersByTime(2500);
    });

    expect(onContinue).not.toHaveBeenCalled();
    expect(document.querySelector('[data-quiz-result-stage="medals"]')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Madalyaları al" })).toBeInTheDocument();
  });

  it("does not reuse the claim tap as a medal collection tap", () => {
    vi.useFakeTimers();
    const geometrySpy = mockMedalGeometry();
    const onContinue = vi.fn();

    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={null}>
          <ResultView
            mode="active"
            results={{
              correct: [],
              incorrect: VOCABULARY_CARDS.slice(0, 10),
              learned: [],
            }}
            selectedCount={10}
            chestOpened={false}
            onContinue={onContinue}
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    act(() => {
      vi.advanceTimersByTime(360);
    });
    act(() => {
      vi.advanceTimersByTime(3500);
    });

    act(() => {
      vi.advanceTimersByTime(1);
    });
    fireEvent.click(screen.getByRole("button", { name: "Madalyaları al" }));
    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(onContinue).not.toHaveBeenCalled();
    expect(document.querySelector("[data-result-medal-center-flight]")).toBeInTheDocument();
    expect(document.querySelectorAll('[data-reward-flight-channel="medals"]')).toHaveLength(0);

    geometrySpy.mockRestore();
  });

  it("starts collection only after an explicit center tap", () => {
    vi.useFakeTimers();
    const geometrySpy = mockMedalGeometry();
    const onContinue = vi.fn();

    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={null}>
          <ResultView
            mode="active"
            results={{
              correct: VOCABULARY_CARDS.slice(0, 9),
              incorrect: VOCABULARY_CARDS.slice(9, 10),
              learned: [],
            }}
            selectedCount={10}
            chestOpened={false}
            onContinue={onContinue}
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    act(() => {
      vi.advanceTimersByTime(360);
    });
    act(() => {
      vi.advanceTimersByTime(3500);
    });

    act(() => {
      vi.advanceTimersByTime(1);
    });
    fireEvent.click(screen.getByRole("button", { name: "Madalyaları al" }));
    act(() => {
      vi.advanceTimersByTime(0);
    });

    const centerTap = document.querySelector<HTMLButtonElement>(
      "[data-result-medal-center-flight] button",
    );
    expect(centerTap).toBeInTheDocument();
    // The center collector intentionally uses pointerdown instead of click so
    // Android cannot reuse the claim button's delayed synthetic click.
    fireEvent.click(centerTap!);

    expect(document.querySelector('[data-reward-flight-channel="medals"]')).not.toBeInTheDocument();

    let randomValue = 0.013;
    mathRandomSpy.mockImplementation(() => {
      randomValue = (randomValue + 0.137) % 1;
      return randomValue;
    });

    fireEvent.pointerDown(centerTap!);
    fireEvent.pointerDown(centerTap!);

    const medalFlight = document.querySelector('[data-reward-flight-channel="medals"]');
    expect(medalFlight).toBeInTheDocument();
    expect(document.querySelectorAll("[data-result-medal-particle-burst]")).toHaveLength(2);
    expect(document.querySelectorAll('[data-result-medal-particle-color="yellow"]')).toHaveLength(48);

    const particleLayer = document.querySelector<HTMLElement>("[data-result-medal-particle-layer]");
    const centerMedal = document.querySelector<HTMLElement>("[data-result-center-medal]");
    expect((medalFlight as HTMLElement).style.zIndex).toBe("200");
    expect(particleLayer?.className).toContain("z-[150]");
    expect(document.querySelector("[data-main-medals-display]")?.parentElement?.className).toContain("z-[260]");
    expect(centerMedal?.className).toContain("z-[322]");

    const bursts = [...document.querySelectorAll<HTMLElement>("[data-result-medal-particle-burst]")];
    const firstBurstParticles = [...bursts[0].querySelectorAll<HTMLElement>(".streak-count-particle")];
    const firstBurstTrajectories = firstBurstParticles.map((particle) =>
      `${particle.style.getPropertyValue("--particle-x")},${particle.style.getPropertyValue("--particle-y")}`,
    );
    expect(new Set(firstBurstTrajectories).size).toBeGreaterThan(1);
    expect(Number.parseFloat(firstBurstParticles[0].style.width)).toBeGreaterThanOrEqual(10);
    const firstParticleX = Number.parseFloat(firstBurstParticles[0].style.getPropertyValue("--particle-x"));
    const firstParticleY = Number.parseFloat(firstBurstParticles[0].style.getPropertyValue("--particle-y"));
    expect(Math.hypot(firstParticleX, firstParticleY)).toBeGreaterThanOrEqual(170);
    expect(
      bursts[1].querySelector<HTMLElement>(".streak-count-particle")?.style.getPropertyValue("--particle-x"),
    ).not.toBe(firstBurstParticles[0].style.getPropertyValue("--particle-x"));

    expect(onContinue).not.toHaveBeenCalled();
    expect(document.querySelector("[data-result-medal-center-flight] button")).toBeInTheDocument();

    geometrySpy.mockRestore();
  });

  it("keeps the collector open when the server reports an already-claimed session", async () => {
    vi.useFakeTimers();
    const geometrySpy = mockMedalGeometry();
    const onContinue = vi.fn();
    claimQuizResultMedalsMock.mockResolvedValueOnce({
      success: true,
      awarded: false,
      medals: 5,
      totalMedals: 17,
    });

    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={testUser}>
          <ResultView
            mode="active"
            results={{
              correct: VOCABULARY_CARDS.slice(0, 10),
              incorrect: [],
              learned: [],
            }}
            selectedCount={10}
            quizSessionId="00000000-0000-4000-8000-000000000001"
            quizFlowTest
            chestOpened={false}
            onContinue={onContinue}
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    act(() => {
      vi.advanceTimersByTime(360);
    });
    act(() => {
      vi.advanceTimersByTime(3500);
    });
    act(() => {
      vi.advanceTimersByTime(1);
    });
    fireEvent.click(screen.getByRole("button", { name: "Madalyaları al" }));

    await act(async () => {
      await Promise.resolve();
    });

    expect(claimQuizResultMedalsMock).toHaveBeenCalledWith(
      "00000000-0000-4000-8000-000000000001",
      5,
    );
    expect(document.querySelector('[data-quiz-medal-rating-value="5"]')).toBeInTheDocument();
    expect(document.querySelector("[data-result-medal-center-flight]")).toBeInTheDocument();
    expect(onContinue).not.toHaveBeenCalled();

    geometrySpy.mockRestore();
  });

  it("keeps the collector open and offers retry when the medal claim fails", async () => {
    vi.useFakeTimers();
    const geometrySpy = mockMedalGeometry();
    const onContinue = vi.fn();
    claimQuizResultMedalsMock.mockRejectedValueOnce(new Error("offline"));

    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={testUser}>
          <ResultView
            mode="active"
            results={{
              correct: VOCABULARY_CARDS.slice(0, 10),
              incorrect: [],
              learned: [],
            }}
            selectedCount={10}
            quizSessionId="00000000-0000-4000-8000-000000000002"
            quizFlowTest
            chestOpened={false}
            onContinue={onContinue}
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    act(() => {
      vi.advanceTimersByTime(360);
    });
    act(() => {
      vi.advanceTimersByTime(3500);
    });
    act(() => {
      vi.advanceTimersByTime(1);
    });
    fireEvent.click(screen.getByRole("button", { name: "Madalyaları al" }));

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole("button", { name: "Tekrar dene" })).toBeInTheDocument();
    expect(document.querySelector("[data-result-medal-center-flight]")).toBeInTheDocument();
    expect(onContinue).not.toHaveBeenCalled();

    geometrySpy.mockRestore();
  });

  it("keeps the motivation screen visible while the main-menu route transition is pending", async () => {
    vi.useFakeTimers();
    const geometrySpy = mockMedalGeometry();
    const onExit = vi.fn();

    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={null}>
          <ResultFlowView
            mode="active"
            selectedLanguage="en"
            results={{
              correct: [],
              incorrect: VOCABULARY_CARDS.slice(0, 1),
              learned: [VOCABULARY_CARDS[1]],
            }}
            selectedCount={1}
            chestOpened={false}
            showChestRewardGate
            chestTier={null}
            remainingActiveCards={1}
            onContinue={vi.fn()}
            onRestart={vi.fn()}
            onExit={onExit}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    act(() => {
      vi.advanceTimersByTime(360);
    });
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    act(() => {
      vi.advanceTimersByTime(1);
    });
    fireEvent.click(screen.getByRole("button", { name: "Madalyaları al" }));

    const medalCollector = document.querySelector<HTMLButtonElement>(
      "[data-result-medal-center-collector]",
    );
    expect(medalCollector).toBeInTheDocument();
    fireEvent.pointerDown(medalCollector!);
    fireEvent.pointerDown(medalCollector!);
    fireEvent.pointerDown(medalCollector!);

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    const chestGate = document.querySelector<HTMLElement>("[data-quiz-chest-reward-layer]");
    expect(chestGate).toBeInTheDocument();
    fireEvent.click(chestGate!.querySelector("button")!);
    await advancePastDeckAdditionAndLeaderboard();

    expect(document.querySelector("[data-quiz-continuation-motivation]")).toBeInTheDocument();
    expect(requestGooglePlayReviewMock).toHaveBeenCalledOnce();
    fireEvent.click(document.querySelector('[data-continuation-action="menu"]')!);

    expect(onExit).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-quiz-continuation-motivation]")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(290);
    });
    expect(document.querySelector("[data-quiz-continuation-motivation]")).toBeInTheDocument();

    geometrySpy.mockRestore();
  });

  it("does not request a review from the motivation screen when no card was learned", async () => {
    vi.useFakeTimers();
    const geometrySpy = mockMedalGeometry();

    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={null}>
          <ResultFlowView
            mode="active"
            selectedLanguage="en"
            results={{
              correct: [],
              incorrect: VOCABULARY_CARDS.slice(0, 1),
              learned: [],
            }}
            selectedCount={1}
            chestOpened={false}
            showChestRewardGate
            chestTier={null}
            remainingActiveCards={1}
            onContinue={vi.fn()}
            onRestart={vi.fn()}
            onExit={vi.fn()}
          />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    act(() => {
      vi.advanceTimersByTime(360);
    });
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    act(() => {
      vi.advanceTimersByTime(1);
    });
    fireEvent.click(screen.getByRole("button", { name: "Madalyaları al" }));

    const medalCollector = document.querySelector<HTMLButtonElement>(
      "[data-result-medal-center-collector]",
    );
    expect(medalCollector).toBeInTheDocument();
    fireEvent.pointerDown(medalCollector!);
    fireEvent.pointerDown(medalCollector!);
    fireEvent.pointerDown(medalCollector!);

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    const chestGate = document.querySelector<HTMLElement>("[data-quiz-chest-reward-layer]");
    expect(chestGate).toBeInTheDocument();
    fireEvent.click(chestGate!.querySelector("button")!);
    await advancePastDeckAdditionAndLeaderboard();

    expect(document.querySelector("[data-quiz-continuation-motivation]")).toBeInTheDocument();
    expect(requestGooglePlayReviewMock).not.toHaveBeenCalled();

    geometrySpy.mockRestore();
  });
});

describe("QuizStation streak celebration", () => {
  function getCurrentCard(cards: typeof VOCABULARY_CARDS) {
    const term = document.querySelector("[data-quiz-card-term]")?.getAttribute("data-quiz-card-term");
    return cards.find((card) => card.term === term);
  }

  async function answerCurrentCardCorrectly(cards: typeof VOCABULARY_CARDS) {
    const card = getCurrentCard(cards);
    expect(card).toBeDefined();
    const answer = getPrimaryCardTranslation(card!, "tr");
    fireEvent.click(screen.getByRole("button", { name: answer }));
  }

  it("shows a streak celebration after 5 consecutive correct answers", async () => {
    const englishCards = VOCABULARY_CARDS.filter(
      (card) => card.language === "en" && card.tier === "A1",
    ).slice(0, 6);

    useInventoryStore.setState({
      cards: [
        ...englishCards.map((card) => ({
          cardId: card.id,
          status: "active" as const,
          correctCount: 0,
          addedAt: "2026-06-09T00:00:00.000Z",
        })),
        learnedInventoryCard,
      ],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation("tr", undefined, "active", undefined, "classic", 6);
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));

    await waitFor(() => {
      expect(getCurrentCard(englishCards)).toBeDefined();
    });

    for (let index = 0; index < 4; index += 1) {
      await answerCurrentCardCorrectly(englishCards);
      const nextButton = await waitFor(() => {
        const button = document.querySelector<HTMLElement>("[data-quiz-next-button]");
        expect(button).toBeEnabled();
        return button!;
      });
      fireEvent.click(nextButton);
      if (index < 3) {
        await waitFor(() => {
          expect(document.querySelector("[data-streak-celebration-view]")).not.toBeInTheDocument();
        });
      }
    }

    await answerCurrentCardCorrectly(englishCards);

    await waitFor(() => {
      expect(document.querySelector("[data-streak-celebration-view]")).toBeInTheDocument();
    });
    expect(document.querySelector("[data-streak-count]")).toHaveAttribute("data-streak-count", "5");
  });

  it("resets the streak after an incorrect answer", async () => {
    const englishCards = VOCABULARY_CARDS.filter(
      (card) => card.language === "en" && card.tier === "A1",
    ).slice(0, 6);

    useInventoryStore.setState({
      cards: [
        ...englishCards.map((card) => ({
          cardId: card.id,
          status: "active" as const,
          correctCount: 0,
          addedAt: "2026-06-09T00:00:00.000Z",
        })),
        learnedInventoryCard,
      ],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation("tr", undefined, "active", undefined, "classic", 6);
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));

    await waitFor(() => {
      expect(getCurrentCard(englishCards)).toBeDefined();
    });

    for (let index = 0; index < 4; index += 1) {
      await answerCurrentCardCorrectly(englishCards);
      const nextButton = await waitFor(() => {
        const button = document.querySelector<HTMLElement>("[data-quiz-next-button]");
        expect(button).toBeEnabled();
        return button!;
      });
      fireEvent.click(nextButton);
    }

    const currentCard = getCurrentCard(englishCards);
    expect(currentCard).toBeDefined();
    const wrongOption = Array.from(document.querySelectorAll("[data-quiz-option]")).find(
      (button) => button.textContent?.trim() !== getPrimaryCardTranslation(currentCard!, "tr"),
    );
    expect(wrongOption).toBeDefined();
    fireEvent.click(wrongOption!);

    await waitFor(() => {
      expect(document.querySelector("[data-streak-celebration-view]")).not.toBeInTheDocument();
    });
  });
});

describe("QuizStation rank-up flow", () => {
  it("opens rank-up between questions and resumes at the next question after closing", async () => {
    const englishCards = VOCABULARY_CARDS
      .filter((card) => card.language === "en" && card.tier === "A1")
      .slice(0, 2);
    const statsAt = (totalPoints: number): ProgressStats => ({
      ...EMPTY_PROGRESS_STATS,
      totalPoints,
      ...getNextRankProgress(totalPoints),
    });

    progressStatsMock.stats = statsAt(190);
    progressStatsMock.refreshStats.mockImplementation(async () => {
      progressStatsMock.stats = statsAt(200);
      useInventoryStore.setState((state) => ({ cards: [...state.cards] }));
    });

    useInventoryStore.setState({
      cards: [
        { cardId: englishCards[0]!.id, status: "active", correctCount: 3, addedAt: "2026-06-09T00:00:00.000Z" },
        { cardId: englishCards[1]!.id, status: "active", correctCount: 3, addedAt: "2026-06-09T00:00:00.000Z" },
        learnedInventoryCard,
      ],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation("tr", undefined, "active", undefined, "classic", 2);
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));
    await waitFor(() => {
      expect(document.querySelector('[data-quiz-card-term="' + englishCards[0]!.term + '"]')).toBeInTheDocument();
    });

    const answerInput = await screen.findByRole("textbox");
    const firstTerm = document.querySelector("[data-quiz-card-term]")?.getAttribute("data-quiz-card-term");
    expect(firstTerm).toBeTruthy();
    const nextTerm = englishCards.find((card) => card.term !== firstTerm)?.term;
    expect(nextTerm).toBeTruthy();
    fireEvent.change(answerInput, { target: { value: firstTerm } });
    fireEvent.keyDown(answerInput, { key: "Enter" });
    const nextButton = await waitFor(() => {
      const button = screen.getAllByRole("button", { name: /Sonraki|next/i })[0];
      expect(button).toBeEnabled();
      return button;
    });
    fireEvent.click(nextButton);

    await waitFor(
      () => expect(screen.getByRole("dialog", { name: /Rütbe|rank/i })).toBeInTheDocument(),
      { timeout: 6_000 },
    );
    expect(document.querySelector('[data-quiz-card-term="' + nextTerm + '"]')).not.toBeInTheDocument();

    const rankUpDialog = screen.getByRole("dialog", { name: /RÃ¼tbe|rank/i });
    expect(rankUpDialog).not.toHaveAttribute("data-no-quiz-fast-forward");
    expect(rankUpDialog).toHaveAttribute("data-quiz-end-triple-tap-screen");

    const continueButton = await screen.findByRole("button", { name: /Devam|continue/i }, { timeout: 5_000 });
    fireEvent.click(continueButton);

    await waitFor(
      () => {
        expect(screen.queryByRole("dialog", { name: /Rütbe|rank/i })).not.toBeInTheDocument();
        expect(document.querySelector('[data-quiz-card-term="' + nextTerm + '"]')).toBeInTheDocument();
      },
      { timeout: 2_000 },
    );
  });
});

describe("QuizStation hydration fallback", () => {
  it("renders the language picker from persisted cards before hydration finishes", () => {
    useInventoryStore.setState({
      cards: [inventoryCard],
      attempts: [],
      hydrated: false,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation();

    expect(screen.queryByRole("heading", { name: /Preparing practice|Alıştırma hazırlanıyor/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /English|İngilizce/i })).toBeVisible();
  });
});

describe("QuizStation progressive preparation", () => {
  it("starts the quiz once the first question batch is ready", async () => {
    const activeCards = VOCABULARY_CARDS.filter(
      (card) => card.language === "en" && card.tier === "B1",
    ).slice(0, 12);
    clearQuizPoolCache();
    useInventoryStore.setState({
      cards: activeCards.map((card) => ({
        cardId: card.id,
        status: "active" as const,
        correctCount: 0,
        addedAt: "2026-06-09T00:00:00.000Z",
      })),
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-learn-quiz-page="quiz"]')).toBeInTheDocument();
    });
  });
});

describe("QuizStation sound feedback", () => {
  beforeEach(() => {
    useInventoryStore.setState({
      cards: [inventoryCard, learnedInventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });
    vi.clearAllMocks();
  });

  it("plays the correct-answer effect after a correct guess", async () => {
    renderQuizStation();
    await startChoiceQuiz();
    fireEvent.click(screen.getByRole("button", { name: correctAnswer }));

    expect(playSoundEffect).toHaveBeenCalledWith("correct");
  });

  it("plays the incorrect-answer effect after a wrong guess", async () => {
    renderQuizStation();
    await startChoiceQuiz();

    const wrongOption = Array.from(document.querySelectorAll("[data-quiz-option]")).find(
      (button) => button.textContent?.trim() !== correctAnswer,
    );

    expect(wrongOption).toBeDefined();
    fireEvent.click(wrongOption!);

    expect(playSoundEffect).toHaveBeenCalledWith("incorrect");
  });

  it("shakes the unanswered mobile card and plays the incorrect haptic twice", async () => {
    const previousInnerWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });

    try {
      renderQuizStation();
      await startChoiceQuiz();
      vi.clearAllMocks();

      let lockedCard = document.querySelector<HTMLElement>('[data-quiz-card-locked="true"]');
      expect(lockedCard).toBeInTheDocument();

      fireEvent.click(lockedCard!);

      expect(vibrate).toHaveBeenCalledTimes(1);
      expect(vibrate).toHaveBeenCalledWith("incorrect");
      expect(document.querySelector('[data-quiz-card-locked-tap-count="1"]')).toHaveClass(
        "animate-quiz-card-locked-shake",
      );

      lockedCard = document.querySelector<HTMLElement>('[data-quiz-card-locked="true"]');
      fireEvent.click(lockedCard!);

      expect(vibrate).toHaveBeenCalledTimes(2);
      expect(document.querySelector('[data-quiz-card-locked-tap-count="2"]')).toHaveClass(
        "animate-quiz-card-locked-shake",
      );

      vi.clearAllMocks();
      fireEvent.click(screen.getByRole("button", { name: correctAnswer }));
      await waitFor(() => {
        expect(document.querySelector('[data-quiz-card-locked="false"]')).toBeInTheDocument();
      });

      const revealedCard = document.querySelector<HTMLElement>('[data-quiz-card-locked="false"]');
      fireEvent.click(revealedCard!);
      expect(vibrate).not.toHaveBeenCalledWith("incorrect");
    } finally {
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        value: previousInnerWidth,
      });
    }
  });

  it("does not make the desktop quiz card respond to the locked-card tap", async () => {
    const previousInnerWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });

    try {
      renderQuizStation();
      await startChoiceQuiz();
      vi.clearAllMocks();

      const lockedCard = document.querySelector<HTMLElement>('[data-quiz-card-locked="false"]');
      expect(lockedCard).toBeInTheDocument();

      fireEvent.click(lockedCard!);

      expect(vibrate).not.toHaveBeenCalledWith("incorrect");
    } finally {
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        value: previousInnerWidth,
      });
    }
  });

  it("renders a listening question with pronunciation options and a skip action", async () => {
    mathRandomSpy
      .mockReset()
      .mockReturnValueOnce(0.75)
      .mockReturnValueOnce(0.75)
      .mockReturnValueOnce(0.1)
      .mockReturnValue(0.75);

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="listening"]')).toBeInTheDocument();
    });

    expect(screen.getByText(testCard.pronunciation)).toBeInTheDocument();
    expect(document.querySelectorAll("[data-quiz-listening-option]")).toHaveLength(3);

    fireEvent.click(document.querySelector<HTMLButtonElement>("[data-quiz-skip]")!);
    expect(playSoundEffect).toHaveBeenCalledWith("incorrect");
  });

  it("renders a definition question instead of the final card-learning text question", async () => {
    mathRandomSpy
      .mockReset()
      .mockReturnValueOnce(0.1)
      .mockReturnValueOnce(0.01)
      .mockReturnValueOnce(0.34)
      .mockReturnValueOnce(0.67)
      .mockReturnValue(0.75);

    useInventoryStore.setState({
      cards: [{ ...inventoryCard, correctCount: 3 }, learnedInventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|İngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="definition"]')).toBeInTheDocument();
    });

    expect(screen.getByText("Bu kelimenin doğru tanımı hangisi?")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-quiz-definition-option]")).toHaveLength(4);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    fireEvent.click(
      document.querySelector<HTMLButtonElement>(
        '[data-quiz-definition-option="Bir konu hakkında veya yaklaşık olarak."]',
      )!,
    );

    expect(playSoundEffect).toHaveBeenCalledWith("correct");
  });

  it("skips a text question without calling AI validation", async () => {
    const fetchSpy = vi.fn(() =>
      Promise.resolve({ json: () => Promise.resolve({ accepted: true }) }),
    );
    vi.stubGlobal("fetch", fetchSpy as unknown as typeof fetch);

    useInventoryStore.setState({
      cards: [{ ...inventoryCard, correctCount: 3 }, learnedInventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation("tr", "text");
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));

    await screen.findByRole("textbox");
    fireEvent.click(document.querySelector<HTMLButtonElement>("[data-quiz-skip]")!);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(playSoundEffect).toHaveBeenCalledWith("incorrect");
  });

  it("can force one normal question type through the real quiz flow", async () => {
    renderQuizStation("tr", "text");
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="text"]')).toBeInTheDocument();
    });

    expect(document.querySelector('[data-quiz-mobile-layout="text"]'))
      .toHaveClass("min-h-full", "justify-center");
    expect(document.querySelector("[data-quiz-text-prompt-term]")).toHaveClass("whitespace-nowrap");
    expect(document.querySelector('[data-quiz-mobile-layout="choice"]')).not.toBeInTheDocument();
    expect(document.querySelector('[data-quiz-mobile-layout="text"]')).toBeInTheDocument();
  });

  it("renders the mobile choice prompt directly below the quiz bar", async () => {
    renderQuizStation();
    await startChoiceQuiz();

    const layout = document.querySelector('[data-quiz-mobile-layout="choice"]');
    const prompt = document.querySelector("[data-quiz-mobile-prompt]");
    const cardSlot = layout?.querySelector("[data-quiz-mobile-card-slot]");
    const card = layout?.querySelector("[data-quiz-mobile-card]");
    const question = layout?.querySelector("[data-quiz-mobile-question]");
    const quizPage = document.querySelector("[data-learn-quiz-page]");

    expect(prompt).toBeInTheDocument();
    expect(prompt?.closest("[data-mobile-quiz-top-bar]")).not.toBeInTheDocument();
    const promptPanel = prompt?.closest("[data-mobile-quiz-question-prompt]");
    expect(promptPanel).toBeInTheDocument();
    expect(promptPanel).toHaveClass("bg-background");
    expect(promptPanel).not.toHaveClass("border-t", "border-white/10", "bg-black");
    expect(quizPage).toHaveClass(
      "max-lg:bottom-[calc(5rem+15px+env(safe-area-inset-bottom))]",
    );
    expect(cardSlot).toHaveClass("order-2");
    expect(question).toHaveClass("order-3");
    expect(card).toHaveClass("w-[min(285px,calc((100vw-3rem)/2))]");
  });

  it("shows a centered true-false question above the card for zero-progress cards", async () => {
    mathRandomSpy
      .mockReset()
      .mockReturnValueOnce(0.75)
      .mockReturnValueOnce(0.25)
      .mockReturnValueOnce(0.75)
      .mockReturnValue(0.75);

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|İngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="true-false"]')).toBeInTheDocument();
    });

    const layout = document.querySelector('[data-quiz-mobile-layout="true-false"]');
    const prompt = document.querySelector("[data-quiz-mobile-prompt]");
    const cardSlot = layout?.querySelector("[data-quiz-mobile-card-slot]");
    const question = layout?.querySelector("[data-quiz-mobile-question]");
    const questionContent = layout?.querySelector('[data-quiz-question-content="true-false"]');

    expect(prompt).toBeInTheDocument();
    expect(prompt?.closest("[data-mobile-quiz-top-bar]")).not.toBeInTheDocument();
    expect(prompt?.closest("[data-mobile-quiz-question-prompt]")).toBeInTheDocument();
    expect(cardSlot).toHaveClass("order-2");
    expect(question).toHaveClass("order-3");
    expect(questionContent).toHaveClass("items-center", "text-center");
    expect(layout?.querySelector("[data-quiz-mobile-card]")).toBeInTheDocument();
    expect(layout?.querySelector("[data-quiz-true-false-meaning]")).toBeInTheDocument();
  });

  it("shows the actual meaning in feedback when a true-false answer is wrong", async () => {
    mathRandomSpy
      .mockReset()
      .mockReturnValueOnce(0.75)
      .mockReturnValueOnce(0.25)
      .mockReturnValueOnce(0.1)
      .mockReturnValueOnce(0)
      .mockReturnValue(0.75);

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|İngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="true-false"]')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Doğru|Correct/i }));

    await waitFor(() => {
        expect(
          document.querySelector("[data-quiz-mobile-feedback]"),
        ).toHaveTextContent(`Dogru cevap: ${formatSuperWaterText("tr", correctAnswer)}`);
    });
  });

  it("shows a six-option sentence completion prompt spoken by an AI Practice character", async () => {
    mathRandomSpy.mockReset().mockReturnValue(0.2);

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="sentence-completion"]')).toBeInTheDocument();
    });

    expect(document.querySelector("[data-quiz-sentence]")).toHaveTextContent("_____");
    expect(document.querySelectorAll("[data-quiz-sentence-option]")).toHaveLength(6);
    expect(document.querySelector('[data-quiz-question-content="sentence-completion"] img')).toBeInTheDocument();
  });

  it("reserves the sentence card slot before feedback so the prompt does not reflow", async () => {
    mathRandomSpy.mockReset().mockReturnValue(0.2);

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ã„Â°ngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="sentence-completion"]')).toBeInTheDocument();
    });

    const cardSlot = document.querySelector<HTMLElement>("[data-quiz-mobile-card-slot]");
    expect(cardSlot).toBeInTheDocument();
    expect(cardSlot).toHaveClass("invisible");
    expect(cardSlot?.querySelector('[data-quiz-mobile-card-kind="sentence-completion"]')).toBeInTheDocument();

    const canonicalOption = Array.from(document.querySelectorAll<HTMLElement>("[data-quiz-sentence-option]")).find(
      (option) => option.textContent?.trim() === testCard.term,
    );
    expect(canonicalOption).toBeDefined();

    fireEvent.click(canonicalOption!);

    await waitFor(() => {
      expect(cardSlot).not.toHaveClass("invisible");
    });
  });

  it("does not call AI validation for the canonical sentence completion answer", async () => {
    const fetchSpy = vi.fn(() => Promise.resolve({ json: () => Promise.resolve({ accepted: true }) }));
    vi.stubGlobal("fetch", fetchSpy as unknown as typeof fetch);
    mathRandomSpy.mockReset().mockReturnValue(0.2);

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ã„Â°ngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="sentence-completion"]')).toBeInTheDocument();
    });

    const canonicalOption = Array.from(document.querySelectorAll<HTMLElement>("[data-quiz-sentence-option]")).find(
      (option) => option.textContent?.trim() === testCard.term,
    );
    expect(canonicalOption).toBeDefined();

    fireEvent.click(canonicalOption!);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(playSoundEffect).toHaveBeenCalledWith("correct");
    expect(canonicalOption).toHaveAttribute("data-quiz-answer-feedback", "correct");
  });

  it("accepts a natural alternative sentence completion through AI validation", async () => {
    let resolveValidation: ((response: { json: () => Promise<{ accepted: boolean }> }) => void) | undefined;
    const fetchSpy = vi.fn(() => new Promise<{ json: () => Promise<{ accepted: boolean }> }>((resolve) => {
      resolveValidation = resolve;
    }));
    vi.stubGlobal("fetch", fetchSpy as unknown as typeof fetch);
    mathRandomSpy.mockReset().mockReturnValue(0.2);

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ã„Â°ngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="sentence-completion"]')).toBeInTheDocument();
    });

    const options = Array.from(document.querySelectorAll<HTMLElement>("[data-quiz-sentence-option]"));
    const alternativeOption = options.find((option) => option.textContent?.trim() !== testCard.term);
    const canonicalOption = options.find((option) => option.textContent?.trim() === testCard.term);
    expect(alternativeOption).toBeDefined();
    expect(canonicalOption).toBeDefined();

    fireEvent.click(alternativeOption!);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(options.every((option) => option.hasAttribute("disabled"))).toBe(true);
      expect(alternativeOption?.querySelector("[data-quiz-sentence-option-loading]")).toBeInTheDocument();
    });

    resolveValidation?.({ json: () => Promise.resolve({ accepted: true }) });

    await waitFor(() => {
      expect(playSoundEffect).toHaveBeenCalledWith("correct");
    });

    const requestBody = (fetchSpy.mock.calls as unknown as Array<[unknown, RequestInit]>)[0]?.[1]?.body;
    const request = JSON.parse(String(requestBody)) as {
      validationKind: string;
      userAnswer: string;
      promptContext: string;
    };
    expect(request.validationKind).toBe("sentence_completion");
    expect(request.userAnswer).toBe(alternativeOption!.textContent?.trim());
    expect(request.promptContext).toContain("Canonical completed sentence:");
    expect(request.promptContext).toContain("User completed sentence:");
    expect(alternativeOption).toHaveAttribute("data-quiz-answer-feedback", "correct");
    expect(canonicalOption).toHaveAttribute("data-quiz-answer-feedback", "idle");
  });

  it("rejects an unnatural sentence completion alternative and reveals the canonical answer", async () => {
    const fetchSpy = vi.fn(() => Promise.resolve({ json: () => Promise.resolve({ accepted: false }) }));
    vi.stubGlobal("fetch", fetchSpy as unknown as typeof fetch);
    mathRandomSpy.mockReset().mockReturnValue(0.2);

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ã„Â°ngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="sentence-completion"]')).toBeInTheDocument();
    });

    const options = Array.from(document.querySelectorAll<HTMLElement>("[data-quiz-sentence-option]"));
    const alternativeOption = options.find((option) => option.textContent?.trim() !== testCard.term);
    const canonicalOption = options.find((option) => option.textContent?.trim() === testCard.term);
    expect(alternativeOption).toBeDefined();
    expect(canonicalOption).toBeDefined();

    fireEvent.click(alternativeOption!);

    await waitFor(() => {
      expect(playSoundEffect).toHaveBeenCalledWith("incorrect");
    });

    expect(alternativeOption).toHaveAttribute("data-quiz-answer-feedback", "incorrect");
    expect(canonicalOption).toHaveAttribute("data-quiz-answer-feedback", "correct");
  });

  it("counts a sentence completion as incorrect when AI validation is rate limited", async () => {
    const fetchSpy = vi.fn(() => Promise.resolve({
      status: 429,
      json: () => Promise.resolve({ errorCode: "ai_daily_limit" }),
    }));
    vi.stubGlobal("fetch", fetchSpy as unknown as typeof fetch);
    mathRandomSpy.mockReset().mockReturnValue(0.2);

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ã„Â°ngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="sentence-completion"]')).toBeInTheDocument();
    });

    const alternativeOption = Array.from(document.querySelectorAll<HTMLElement>("[data-quiz-sentence-option]")).find(
      (option) => option.textContent?.trim() !== testCard.term,
    );
    expect(alternativeOption).toBeDefined();

    fireEvent.click(alternativeOption!);

    await waitFor(() => {
      expect(playSoundEffect).toHaveBeenCalledWith("incorrect");
    });
  });

  it("counts a sentence completion as incorrect when AI validation fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("network error"))) as unknown as typeof fetch,
    );
    mathRandomSpy.mockReset().mockReturnValue(0.2);

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ã„Â°ngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-mobile-layout="sentence-completion"]')).toBeInTheDocument();
    });

    const alternativeOption = Array.from(document.querySelectorAll<HTMLElement>("[data-quiz-sentence-option]")).find(
      (option) => option.textContent?.trim() !== testCard.term,
    );
    expect(alternativeOption).toBeDefined();

    fireEvent.click(alternativeOption!);

    await waitFor(() => {
      expect(playSoundEffect).toHaveBeenCalledWith("incorrect");
    });
  });

  it("reserves the next-card slot before a choice answer is shown", async () => {
    renderQuizStation();
    await startChoiceQuiz();

    const slot = document.querySelector<HTMLElement>("[data-quiz-next-slot]");
    const nextButton = document.querySelector<HTMLElement>(
      "[data-quiz-next-button]",
    );

    expect(slot).toContainElement(nextButton);
    expect(nextButton).toHaveClass("invisible");
    expect(nextButton).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: correctAnswer }));

    expect(slot).toContainElement(nextButton);
    expect(nextButton).not.toHaveClass("invisible");
    expect(nextButton).toBeEnabled();
  });

  it("uses one mobile quiz control bar for exit and session progress", async () => {
    renderQuizStation();
    await startChoiceQuiz();

    const bar = document.querySelector<HTMLElement>("[data-mobile-quiz-top-bar]");
    const progress = bar?.querySelector<HTMLElement>("[data-quiz-session-progress]");
    const progressTrack = progress?.querySelector<HTMLElement>("div.relative > div");
    const progressIndicator = progress?.querySelector<HTMLElement>("[data-progress-indicator]");

    expect(bar).toBeInTheDocument();
    expect(document.querySelector("[data-mobile-quiz-top-bars]")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Çık" })).toBeInTheDocument();
    expect(progress).toHaveAttribute("aria-valuenow", "1");
    expect(progressTrack).toHaveClass("h-3.5", "rounded-full");
    expect(progressIndicator).toHaveClass("bg-amber-400");
    expect(progressIndicator).not.toHaveClass("bg-gradient-to-r");
    expect(bar?.querySelector("[data-quiz-progress-midpoint]")).not.toBeInTheDocument();
    expect(bar?.querySelector("[data-quiz-progress-end]")).not.toBeInTheDocument();
    expect(bar?.querySelector("[data-quiz-total-score]")).not.toBeInTheDocument();
  });

  it("reveals and then updates progress without moving the quiz layout", async () => {
    renderQuizStation();
    await startChoiceQuiz();
    vi.useFakeTimers();

    const layout = document.querySelector("[data-quiz-mobile-layout]");
    const card = document.querySelector<HTMLElement>("[data-quiz-mobile-card]");

    expect(layout).toBeInTheDocument();
    expect(card).toHaveAttribute("data-quiz-card-feedback", "idle");
    expect(document.querySelector("[data-card-footer-mode='empty']")).toBeInTheDocument();
    expect(document.querySelector("[data-card-progress]")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: correctAnswer }));

    // The answer flip completes before the card starts moving toward the center.
    expect(card).toHaveAttribute("data-quiz-card-feedback", "idle");
    expect(layout).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(270);
    });

    expect(card).toHaveAttribute("data-quiz-card-feedback", "growing");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(480);
    });

    expect(card).toHaveAttribute("data-quiz-card-feedback", "revealing");
    expect(document.querySelector("[data-card-footer-mode='progress']")).toBeInTheDocument();
    expect(document.querySelector("[data-card-progress]")).toHaveTextContent("0/2");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(card).toHaveAttribute("data-quiz-card-feedback", "updating");
    expect(document.querySelector("[data-card-progress]")).toHaveTextContent("1/2");
    expect(playSoundEffect).toHaveBeenCalledWith("points");
    expect(document.querySelector("[data-progress-indicator-overlay]")).toBeInTheDocument();
  });

  it("lets the next-question action skip the card progress animation", async () => {
    useInventoryStore.setState({
      cards: [
        inventoryCard,
        {
          ...inventoryCard,
          cardId: additionalActiveCard.id,
        },
        learnedInventoryCard,
      ],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });
    renderQuizStation();
    await startChoiceQuiz();
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole("button", { name: correctAnswer }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(270);
    });
    expect(document.querySelector("[data-quiz-mobile-card]")).toHaveAttribute(
      "data-quiz-card-feedback",
      "growing",
    );

    fireEvent.click(document.querySelector<HTMLElement>("[data-quiz-next-button]")!);

    expect(document.querySelector("[data-quiz-mobile-card]")).toHaveAttribute(
      "data-quiz-card-feedback",
      "idle",
    );
    expect(document.querySelector("[data-card-footer-mode='empty']")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });

    expect(document.querySelector("[data-card-progress]")).not.toBeInTheDocument();
  });

  it("does not run the progress animation for a card-learning question", async () => {
    useInventoryStore.setState({
      cards: [{ ...inventoryCard, correctCount: 3 }, learnedInventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });
    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));

    const input = await screen.findByRole("textbox");
    fireEvent.change(input, { target: { value: testCard.term } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(playSoundEffect).toHaveBeenCalledWith("correct");
    });

    expect(document.querySelector("[data-card-progress]")).not.toBeInTheDocument();
  });

  it("shows the learned-card celebration as soon as answer feedback settles", async () => {
    useInventoryStore.setState({
      cards: [{ ...inventoryCard, correctCount: 3 }, learnedInventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation("tr", "choice");
    await startChoiceQuiz();
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole("button", { name: correctAnswer }));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(QUIZ_BUTTON_FEEDBACK_DURATION_MS + 51);
    });

    const celebration = document.querySelector("[data-quiz-celebration]");
    expect(celebration).toBeInTheDocument();
    expect(celebration?.querySelector("[data-card-progress-medal]")).toBeInTheDocument();
    expect(celebration?.querySelector("[data-card-progress]")).not.toBeInTheDocument();
    expect(celebration?.querySelector(`button[aria-label=\"${testCard.term} Sor\"]`)).not.toBeInTheDocument();
  });

  it("does not mount a confetti canvas on the learned-card reward screen", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <AuthSessionProvider user={null}>
          <CelebrationView card={testCard} basePoints={0} onContinue={vi.fn()} />
        </AuthSessionProvider>
      </LocaleProvider>,
    );

    expect(document.querySelector("[data-quiz-learned-confetti-canvas]")).not.toBeInTheDocument();

    fireEvent.click(document.querySelector<HTMLElement>("[data-quiz-celebration]")!);

    expect(document.querySelector("[data-quiz-learned-confetti-canvas]")).not.toBeInTheDocument();
    expect(document.querySelector("[data-quiz-celebration-card]")).toHaveClass("animate-quiz-learned-card-reward");
  });

  it("renders the visual group question inside the Learn quiz flow", async () => {
    const groupedCard = VOCABULARY_CARDS.find(
      (card) => card.language === "en" && card.englishKey === "apple",
    )!;

    useInventoryStore.setState({
      cards: [
        { ...inventoryCard, cardId: groupedCard.id },
        learnedInventoryCard,
      ],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation("tr", "group");
    fireEvent.click(screen.getByRole("button", { name: /English|İngilizce/i }));

    await waitFor(() => {
      expect(document.querySelector('[data-quiz-question-content="group"]')).toBeInTheDocument();
    });

    expect(document.querySelectorAll("[data-quiz-group-option]")).toHaveLength(6);
    expect(document.querySelector("[data-quiz-reroll]")).toBeInTheDocument();
  });

  it("places the text-answer question above the card on mobile", async () => {
    useInventoryStore.setState({
      cards: [{ ...inventoryCard, correctCount: 3 }, learnedInventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));
    await screen.findByRole("textbox");

    const layout = document.querySelector('[data-quiz-mobile-layout="text"]');
    const cardSlot = layout?.querySelector("[data-quiz-mobile-card-slot]");
    const card = layout?.querySelector("[data-quiz-mobile-card]");
    const question = layout?.querySelector("[data-quiz-mobile-question]");

    expect(question).toHaveClass("order-1");
    expect(cardSlot).toHaveClass("order-2");
    expect(card).not.toHaveClass("origin-top", "scale-[1.12]");
  });

  it("does not show the mobile learning splash on the first text question", async () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 390,
    });
    useInventoryStore.setState({
      cards: [{ ...inventoryCard, correctCount: 3 }, learnedInventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation();
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));
    await screen.findByRole("textbox");

    expect(document.querySelector("[data-learning-quiz-splash]")).not.toBeInTheDocument();

    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1024,
    });
  });

  it("asks for a language before starting when multiple languages are available", async () => {
    useInventoryStore.setState({
      cards: [inventoryCard, { ...inventoryCard, cardId: germanCard.id }],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation();

    expect(screen.getByRole("heading", { name: "Alıştırma dilini seç" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Almanca/ }));

    await screen.findByRole("heading", { name: germanCard.term });
  });

  it("does not list the current site language as a practice language", () => {
    useInventoryStore.setState({
      cards: [inventoryCard, { ...inventoryCard, cardId: germanCard.id }],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation("en");

    expect(screen.getByRole("heading", { name: "Choose a practice language" })).toBeVisible();
    expect(screen.getByText("English is hidden because it's the site language.")).toBeVisible();
    expect(screen.queryByRole("button", { name: /English/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /German/i })).toBeVisible();
  });

  it("shows a card-flipping learned-limit screen and skips without recording an answer", async () => {
    const learnedCards = VOCABULARY_CARDS.filter((card) => card.id !== testCard.id)
      .slice(0, 50)
      .map<InventoryCard>((card, index) => ({
        cardId: card.id,
        status: "learned",
        correctCount: 4,
        addedAt: `2026-06-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`,
        learnedAt: `2026-06-${String(index + 1).padStart(2, "0")}T01:00:00.000Z`,
      }));

    useInventoryStore.setState({
      cards: [
        {
          ...inventoryCard,
          correctCount: 3,
        },
        ...learnedCards,
      ],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });
    quizCountSelectionTestState.autoSelectCount = 1;

    renderQuizStation("tr");
    fireEvent.click(screen.getByRole("button", { name: /English/i }));

    const limitScreen = await screen.findByTestId("quiz-learned-card-limit");
    expect(limitScreen).toBeVisible();
    expect(limitScreen.closest('[data-learn-quiz-page="quiz"]')).not.toBeNull();
    const limitLayout = document.querySelector('[data-quiz-mobile-layout="learned-card-limit"]');
    expect(limitLayout).toContainElement(limitScreen);
    expect(limitLayout).toHaveClass("h-full", "flex-1", "overflow-hidden");
    expect(screen.getByRole("heading", { name: "Kart öğrenme kotan doldu" })).toBeVisible();
    expect(screen.getByText("Bu kartı öğrenebilmek için PREMIUM aboneliğini ücretsizce başlat!")).toBeVisible();
    const limitActions = document.querySelector("[data-quiz-learned-card-limit-actions]");
    expect(limitActions).toHaveClass("fixed", "inset-x-0", "bottom-0");
    expect(limitActions?.tagName).toBe("DIV");
    expect(limitActions?.parentElement).toBe(document.body);
    expect(limitActions).toBeVisible();
    expect(limitActions?.querySelector("[data-quiz-skip]")).toHaveClass(
      "quiz-action-scale",
      "bg-rose-500",
      "h-12",
      "min-h-12",
    );
    expect(document.querySelector("[data-quiz-learned-card-limit-content]")).not.toHaveClass("pb-[11rem]");
    expect(document.querySelector("[data-quiz-learned-card-limit-content]")).toHaveClass(
      "absolute",
      "top-[6px]",
      "z-30",
    );
    expect(screen.getByRole("heading", { name: "Kart öğrenme kotan doldu" })).toHaveClass(
      "text-4xl",
      "leading-[0.85]",
      "sm:text-5xl",
    );
    expect(screen.getByText("Bu kartı öğrenebilmek için PREMIUM aboneliğini ücretsizce başlat!")).toHaveClass(
      "text-lg",
      "sm:text-xl",
    );
    expect(document.querySelector("[data-quiz-learned-card-limit-card-stage]")).toHaveClass(
      "absolute",
      "inset-0",
      "translate-y-[35px]",
    );
    expect(document.querySelector("[data-quiz-learned-card-limit-card]")).toHaveClass(
      "aspect-[3/4]",
      "w-[min(61vw,17rem)]",
      "rounded-[12%/8.5%]",
    );
    expect(
      limitActions?.querySelector('[data-restriction-subscription-details="basic_monthly"]'),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Geç" })).toBeVisible();

    const cardButton = limitScreen.querySelector<HTMLElement>('[role="button"]');
    const card = limitScreen.querySelector<HTMLElement>("[data-card-face]");
    expect(card).toHaveAttribute("data-card-face", "front");
    fireEvent.click(cardButton!);
    expect(card).toHaveAttribute("data-card-face", "back");
    fireEvent.click(cardButton!);
    expect(card).toHaveAttribute("data-card-face", "front");

    expect(useInventoryStore.getState().cards.filter((card) => card.status === "learned")).toHaveLength(50);
    fireEvent.click(screen.getByRole("button", { name: "Geç" }));
    await waitFor(() => expect(document.querySelector("[data-quiz-learned-card-limit]")).not.toBeInTheDocument());
    expect(useInventoryStore.getState().cards.find(({ cardId }) => cardId === testCard.id)?.correctCount).toBe(3);
    expect(useInventoryStore.getState().attempts).toHaveLength(0);
  });

  it("resumes the blocked question after a verified subscription and records its learning answer", async () => {
    clearQuizPoolCache();
    const originalRecordAnswer = useInventoryStore.getState().recordAnswer;
    const recordAnswerSpy = vi.fn(originalRecordAnswer);
    restoreRecordAnswerAction = () => useInventoryStore.setState({ recordAnswer: originalRecordAnswer });
    const learnedCards = VOCABULARY_CARDS.filter((card) => card.id !== testCard.id)
      .slice(0, 50)
      .map<InventoryCard>((card, index) => ({
        cardId: card.id,
        status: "learned",
        correctCount: 4,
        addedAt: `2026-06-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`,
        learnedAt: `2026-06-${String(index + 1).padStart(2, "0")}T01:00:00.000Z`,
      }));

    useInventoryStore.setState({
      cards: [{ ...inventoryCard, correctCount: 3 }, ...learnedCards],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
      recordAnswer: recordAnswerSpy,
    });
    quizCountSelectionTestState.autoSelectCount = 1;

    renderQuizStation("tr", "choice");
    fireEvent.click(screen.getByRole("button", { name: /English/i }));

    const liveQuizPage = () => Array.from(
      document.querySelectorAll<HTMLElement>('[data-learn-quiz-page="quiz"]'),
    ).find((element) => !element.closest("[data-quiz-transition-fallback-old]")) ?? null;
    const limitScreen = await waitFor(() => {
      const screenElement = liveQuizPage()?.querySelector<HTMLElement>("[data-testid='quiz-learned-card-limit']");
      expect(screenElement).toBeVisible();
      return screenElement!;
    });
    expect(limitScreen).toHaveTextContent(testCard.term);

    fireEvent.click(document.querySelector('[data-restriction-subscription-details="basic_monthly"]')!);
    const purchaseSuccess = quizSubscriptionTestState.openSubscriptionDetails.mock.calls[0]?.[1]?.onPurchaseSuccess;
    expect(purchaseSuccess).toBeTypeOf("function");

    const basicEntitlements: UserEntitlements = {
      plan: "basic",
      effectivePlan: "basic",
      status: "active",
      provider: "google_play",
      limits: {
        activeCards: null,
        learnedCards: null,
        aiDailyMessages: 30,
        aiMonthlyMessages: 900,
      },
      customerPortalUrl: null,
      endsAt: "2099-01-01T00:00:00.000Z",
    };

    await act(async () => {
      // Google Play verification applies the authoritative entitlement before
      // the subscription overlay finishes its closing animation.
      quizSubscriptionTestState.setEntitlements(basicEntitlements);
      purchaseSuccess?.();
      await new Promise((resolve) => window.setTimeout(resolve, 350));
    });

    await waitFor(() => {
      expect(liveQuizPage()?.querySelector("[data-quiz-learned-card-limit]")).not.toBeInTheDocument();
      expect(liveQuizPage()?.querySelector("[data-quiz-option]")).toBeVisible();
    });
    expect(liveQuizPage()?.querySelector("[data-quiz-mobile-question]")).toHaveTextContent(testCard.term);
    expect(quizSubscriptionTestState.refreshEntitlements).toHaveBeenCalledOnce();

    const correctOption = Array.from(liveQuizPage()!.querySelectorAll<HTMLButtonElement>("[data-quiz-option]"))
      .find((option) => option.getAttribute("data-quiz-option") === correctAnswer);
    expect(correctOption).toBeDefined();
    expect(correctOption).toBeEnabled();
    fireEvent.click(correctOption!);

    await waitFor(() => expect(recordAnswerSpy).toHaveBeenCalledOnce(), { timeout: 5_000 });
    expect(recordAnswerSpy.mock.calls[0]?.[0]).toMatchObject({
      cardId: testCard.id,
      correctAnswer,
      isCorrect: true,
    });
    await waitFor(() => expect(useInventoryStore.getState().attempts).toHaveLength(1), { timeout: 5_000 });
    expect(useInventoryStore.getState().cards.find(({ cardId }) => cardId === testCard.id)).toMatchObject({
      cardId: testCard.id,
      correctCount: 4,
      status: "learned",
    });
  });

  it("does not call AI validation when the text answer is directly correct", async () => {
    const fetchSpy = vi.fn(() =>
      Promise.resolve({ json: () => Promise.resolve({ accepted: true }) }),
    );
    vi.stubGlobal("fetch", fetchSpy as unknown as typeof fetch);

    useInventoryStore.setState({
      cards: [{ ...inventoryCard, correctCount: 3 }, learnedInventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation("tr");
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));

    const input = await screen.findByRole("textbox");
    fireEvent.change(input, { target: { value: testCard.term } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(playSoundEffect).toHaveBeenCalledWith("correct");
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("uses AI validation for a wrong text answer when the free daily limit is available", async () => {
    const fetchSpy = vi.fn(() =>
      Promise.resolve({ json: () => Promise.resolve({ accepted: true }) }),
    );
    vi.stubGlobal("fetch", fetchSpy as unknown as typeof fetch);

    useInventoryStore.setState({
      cards: [{ ...inventoryCard, correctCount: 3 }, learnedInventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });
    quizCountSelectionTestState.autoSelectCount = 1;

    renderQuizStation("tr");
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));

    const input = await screen.findByRole("textbox");
    fireEvent.change(input, { target: { value: "obviously wrong guess" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    expect(playSoundEffect).toHaveBeenCalledWith("correct");
  });

  it("shows the subscription restriction when the server rejects exhausted free AI quota", async () => {
    const fetchSpy = vi.fn((input: RequestInfo | URL) => {
      void input;
      return Promise.resolve({
        status: 429,
        json: () => Promise.resolve({ errorCode: "ai_daily_limit" }),
      });
    });
    vi.stubGlobal("fetch", fetchSpy as unknown as typeof fetch);

    useInventoryStore.setState({
      cards: [{ ...inventoryCard, correctCount: 3 }, learnedInventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });
    quizCountSelectionTestState.autoSelectCount = 1;

    renderQuizStation("tr");
    fireEvent.click(screen.getByRole("button", { name: /English|Ä°ngilizce/i }));

    const input = await screen.findByRole("textbox");
    fireEvent.change(input, { target: { value: "wrong again" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible());
    const validationCalls = fetchSpy.mock.calls.filter(([input]) =>
      String(input) === "/api/quiz/validate-answer",
    );
    expect(validationCalls).toHaveLength(1);
    expect(playSoundEffect).not.toHaveBeenCalledWith("incorrect");
  });
});

describe("QuizStation learned-review transitions", () => {
  it("advances once when the answer animation and fallback timer both complete", async () => {
    const learnedCards = [testCard, learnedCardCandidate];
    useInventoryStore.setState({
      cards: learnedCards.map((card) => ({
        cardId: card.id,
        status: "learned" as const,
        correctCount: 4,
        addedAt: "2026-06-09T00:00:00.000Z",
        learnedAt: "2026-06-09T01:00:00.000Z",
      })),
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });
    quizCountSelectionTestState.autoSelectCount = 2;

    renderQuizStation("tr", undefined, "learned", "en");
    await waitFor(() => {
      expect(document.querySelector('[data-learn-quiz-page="quiz"]')).toBeInTheDocument();
    });

    const liveQuizPage = () =>
      Array.from(
        document.querySelectorAll<HTMLElement>('[data-learn-quiz-page="quiz"]'),
      ).find((element) => !element.closest("[data-quiz-transition-fallback-old]")) ?? null;
    const outgoingTerm = liveQuizPage()
      ?.querySelector<HTMLElement>("[data-quiz-question-content] h2")
      ?.textContent?.trim();
    const outgoingCard = learnedCards.find((card) => card.term === outgoingTerm);
    expect(outgoingCard).toBeDefined();

    const correctAnswer = getPrimaryCardTranslation(outgoingCard!, "tr");
    const correctOption = Array.from(
      liveQuizPage()!.querySelectorAll<HTMLButtonElement>("[data-quiz-option]"),
    ).find((option) => option.textContent?.trim() === correctAnswer);
    expect(correctOption).toBeDefined();
    fireEvent.click(correctOption!);

    const answeredCorrectOption = await waitFor(() => {
      const option = Array.from(
        liveQuizPage()!.querySelectorAll<HTMLButtonElement>("[data-quiz-option]"),
      ).find((candidate) => candidate.textContent?.trim() === correctAnswer);
      expect(option).toHaveAttribute("data-quiz-answer-feedback", "correct");
      return option!;
    });
    const animationEnd = new Event("animationend", { bubbles: true });
    Object.defineProperty(animationEnd, "animationName", {
      value: "quiz-word-button-correct",
    });
    answeredCorrectOption.dispatchEvent(animationEnd);

    let nextTerm = "";
    await waitFor(() => {
      const outgoingSnapshot = document.querySelector<HTMLElement>(
        "[data-quiz-transition-fallback-old] [data-quiz-question-content] h2",
      );
      expect(outgoingSnapshot?.textContent?.trim()).toBe(outgoingTerm);
      expect(outgoingSnapshot?.closest("[data-quiz-transition-fallback-old]")).toHaveClass(
        "quiz-transition-fallback-old",
      );
      const livePageHeading = liveQuizPage()?.querySelector<HTMLElement>(
        "[data-quiz-question-content] h2",
      );
      expect(livePageHeading?.textContent?.trim()).not.toBe(outgoingTerm);
      expect(livePageHeading?.closest("[data-quiz-mobile-layout]")).toHaveClass(
        "quiz-flow-enter-right",
      );
      nextTerm = livePageHeading?.textContent?.trim() ?? "";
    });

    await act(async () => {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 900));
    });

    expect(document.querySelector('[data-learn-quiz-page="quiz"]')).toBeInTheDocument();
    expect(
      liveQuizPage()?.querySelector<HTMLElement>("[data-quiz-question-content] h2")
        ?.textContent?.trim(),
    ).toBe(nextTerm);
    expect(document.querySelector("[data-quiz-transition-fallback-old]")).not.toBeInTheDocument();
  });
});

describe("QuizStation practice presentation", () => {
  it("shows the presentation choice before count selection for a preselected language", async () => {
    useInventoryStore.setState({
      cards: [inventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation("tr", undefined, "active", "en", null);

    expect(await screen.findByTestId("quiz-presentation-selection")).toBeVisible();
    expect(document.querySelector("[data-quiz-count-selection]")).not.toBeInTheDocument();
  });

  it("asks for a presentation after language selection and lets the learner choose easy practice", async () => {
    useInventoryStore.setState({
      cards: [inventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });

    renderQuizStation("tr", undefined, "active", undefined, null, null);
    fireEvent.click(screen.getByRole("button", { name: /English|İngilizce/i }));

    const selection = await screen.findByTestId("quiz-presentation-selection");
    expect(selection).toBeVisible();
    expect(selection.querySelector("#quiz-presentation-title"))
      .toHaveClass("font-super-water");
    expect(selection.textContent).not.toContain("Kartlarla");
    expect(selection.querySelector("button")).toHaveClass("font-super-water");
    expect(selection.querySelector('[data-quiz-presentation="classic"]'))
      .toHaveClass("font-super-water");
    expect(getMobileNavbarBackOverride()).toBe(true);
    expect(screen.queryByRole("button", { name: /Geri|Back/i })).not.toBeInTheDocument();
    fireEvent.click(selection.querySelector('[data-quiz-presentation="easy"]')!);

    fireEvent.animationEnd(
      selection.querySelector('[data-quiz-presentation="easy"]')!,
      { animationName: "quiz-word-button-correct" },
    );

    await waitFor(() => {
      expect(document.querySelector("[data-quiz-count-selection]")).toBeInTheDocument();
    });
    act(() => requestMobileNavbarBack());
    expect(await screen.findByTestId("quiz-presentation-selection")).toBeVisible();
    act(() => requestMobileNavbarBack());
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
  });

  it("preserves the card-progress interstitial after a right swipe and reverses that first transition", async () => {
    useInventoryStore.setState({
      cards: [inventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });
    quizCountSelectionTestState.autoSelectCount = 1;

    renderQuizStation("tr", undefined, "active", "en", "easy");
    await waitFor(() => {
      expect(document.querySelector("[data-quiz-practice-swipe-card]"))
        .toBeInTheDocument();
    });
    const swipeCard = document.querySelector<HTMLElement>("[data-quiz-practice-swipe-card]")!;
    fireEvent.keyDown(swipeCard, { key: "ArrowRight" });

    await waitFor(() => {
      expect(document.querySelector("[data-quiz-card-progress-reveal]")).toBeInTheDocument();
    }, { timeout: 5_000 });
    expect(document.documentElement).toHaveAttribute("data-quiz-flow-reverse-transition", "true");
    expect(document.querySelector(".quiz-transition-fallback-exit-right")).toBeInTheDocument();
    expect(document.querySelector("[data-quiz-card-progress-reveal] .quiz-flow-enter-right"))
      .toBeInTheDocument();
    await waitFor(() => {
      expect(document.documentElement).not.toHaveAttribute("data-quiz-flow-reverse-transition");
      expect(document.querySelector("[data-quiz-card-progress-reveal] .quiz-flow-enter-right"))
        .not.toBeInTheDocument();
    }, { timeout: 1_500 });
  });

  it("starts the five-card matching lesson immediately after five right-swiped learnable cards", async () => {
    const batchCards = VOCABULARY_CARDS
      .filter((card) => card.language === "en" && card.tier === "A1")
      .slice(0, 5);
    useInventoryStore.setState({
      cards: batchCards.map((card) => ({
        cardId: card.id,
        status: "active",
        correctCount: 1,
        addedAt: "2026-06-09T00:00:00.000Z",
      })),
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });
    quizCountSelectionTestState.autoSelectCount = 5;
    renderQuizStation("tr", undefined, "active", "en", "easy", 5);

    const getLiveSwipeCard = () => Array.from(
      document.querySelectorAll<HTMLElement>("[data-quiz-practice-swipe-card]"),
    ).find((element) => !element.closest("[data-quiz-transition-fallback-old]")) ?? null;

    for (let index = 0; index < 5; index += 1) {
      const swipeCard = await waitFor(() => {
        const element = getLiveSwipeCard();
        if (!element) throw new Error("Waiting for the next easy-quiz card");
        return element;
      }, { timeout: 5_000 });
      if (swipeCard.getAttribute("data-quiz-practice-card-revealed") !== "true") {
        fireEvent.keyDown(swipeCard, { key: " " });
        await waitFor(() => expect(swipeCard).toHaveAttribute("data-quiz-practice-card-revealed", "true"));
      }
      fireEvent.keyDown(swipeCard, { key: "ArrowRight" });

      if (index < 4) {
        await waitFor(() => expect(getLiveSwipeCard()).not.toBe(swipeCard), { timeout: 5_000 });
      }
    }

    await waitFor(() => {
      expect(document.querySelector("[data-easy-learning-matching-screen]")).toBeInTheDocument();
      expect(document.querySelectorAll("[data-bonus-term]")).toHaveLength(5);
    }, { timeout: 5_000 });
    expect(document.querySelector("[data-easy-learning-quiz-stage]"))
      .toHaveAttribute("data-learn-quiz-page", "easy-learning");
    expect(document.querySelector("[data-easy-learning-matching-screen]"))
      .toHaveClass("quiz-flow-enter-right");
    expect(useInventoryStore.getState().cards.every((card) => card.correctCount === 1)).toBe(true);

    const pairIds = Array.from(document.querySelectorAll<HTMLElement>("[data-bonus-term]"))
      .map((element) => element.dataset.bonusTerm)
      .filter((id): id is string => Boolean(id));
    for (const id of pairIds) {
      fireEvent.click(document.querySelector(`[data-bonus-term="${id}"]`)!);
      fireEvent.click(document.querySelector(`[data-bonus-meaning="${id}"]`)!);
    }

    await waitFor(() => {
      expect(document.querySelector("[data-quiz-transition-fallback-old][data-easy-learning-matching-screen]"))
        .toBeInTheDocument();
      expect(document.querySelector("[data-quiz-celebration]"))
        .toHaveClass("quiz-flow-enter-right");
    }, { timeout: 5_000 });
    await waitFor(() => {
      expect(useInventoryStore.getState().cards.every((card) => card.status === "learned")).toBe(true);
    }, { timeout: 5_000 });

    const getCelebrationCardId = () => {
      const celebrationCard = document.querySelector<HTMLElement>("[data-quiz-celebration-card]");
      if (!celebrationCard) return null;
      return batchCards.find((card) => celebrationCard.textContent?.includes(card.term))?.id ?? null;
    };

    const firstCelebrationCardId = getCelebrationCardId();
    expect(firstCelebrationCardId).not.toBeNull();
    expect(document.querySelector("[data-quiz-celebration-card]"))
      .not.toHaveClass("animate-quiz-learned-card-reward");

    fireEvent.click(document.querySelector<HTMLElement>("[data-quiz-celebration]")!);
    let secondCelebrationCardId: string | null = null;
    await waitFor(() => {
      secondCelebrationCardId = getCelebrationCardId();
      expect(secondCelebrationCardId).not.toBeNull();
      expect(secondCelebrationCardId).not.toBe(firstCelebrationCardId);
    }, { timeout: 10_000 });
    expect(document.querySelector("[data-quiz-celebration-card]"))
      .not.toHaveClass("animate-quiz-learned-card-reward");

    fireEvent.click(document.querySelector<HTMLElement>("[data-quiz-celebration]")!);
    await waitFor(() => {
      const thirdCelebrationCardId = getCelebrationCardId();
      expect(thirdCelebrationCardId).not.toBeNull();
      expect(thirdCelebrationCardId).not.toBe(secondCelebrationCardId);
    }, { timeout: 10_000 });
    expect(document.querySelector("[data-quiz-celebration-card]"))
      .not.toHaveClass("animate-quiz-learned-card-reward");
  });

  it("keeps easy-practice cards face down and blocks swiping until they are revealed", async () => {
    useInventoryStore.setState({
      cards: [inventoryCard],
      attempts: [],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudError: "",
    });
    quizCountSelectionTestState.autoSelectCount = 1;

    renderQuizStation("tr", undefined, "active", "en", "easy");
    const swipeCard = await screen.findByRole("group", { name: new RegExp(testCard.term) });

    expect(document.querySelector('[data-quiz-mobile-layout="easy-practice"]'))
      .toHaveClass("min-h-full", "justify-center");
    expect(document.querySelector("[data-quiz-practice-swipe]")).toBeInTheDocument();
    expect(swipeCard).toHaveAttribute("data-quiz-practice-card-revealed", "false");
    expect(document.querySelector("[data-quiz-practice-card-face] [data-card-face='back']"))
      .toBeInTheDocument();
    expect(document.querySelector("[data-mobile-quiz-question-prompt] [data-revealed]"))
      .toHaveAttribute("data-revealed", "false");
    expect(document.querySelector("[data-mobile-quiz-question-prompt] [data-quiz-practice-prompt-text]"))
      .toHaveClass("line-clamp-2", "whitespace-normal", "text-[22px]", "leading-[1]");
    fireEvent.keyDown(swipeCard, { key: "ArrowLeft" });
    expect(document.querySelector("[data-quiz-word-repetition-intro]")).not.toBeInTheDocument();

    fireEvent.keyDown(swipeCard, { key: " " });
    await waitFor(() => {
      expect(swipeCard).toHaveAttribute("data-quiz-practice-card-revealed", "true");
    });
    expect(document.querySelector("[data-mobile-quiz-question-prompt] [data-revealed]"))
      .toHaveAttribute("data-revealed", "true");
    expect(document.querySelector("[data-quiz-practice-card-face] [data-card-face='front']"))
      .toBeInTheDocument();
    fireEvent.keyDown(swipeCard, { key: "ArrowLeft" });

    await waitFor(() => {
      expect(document.querySelector("[data-quiz-word-repetition-intro]")).toBeInTheDocument();
    }, { timeout: 5_000 });
    expect(document.querySelector("[data-quiz-mobile-feedback]")).toHaveAttribute("aria-hidden", "true");
  });
});

function renderQuizStation(
  locale: LocaleCode = "tr",
  normalQuestionType?: NormalQuizItem["questionType"],
  mode: "active" | "learned" = "active",
  initialLanguage?: LanguageCode,
  initialPresentationMode: QuizPresentationMode | null = "classic",
  autoSelectCount?: number | null,
) {
  // Most flow tests exercise question/answer behavior, not the count picker.
  // Keep their default path on one card while allowing a test to request a
  // different count explicitly.
  if (autoSelectCount !== undefined) {
    quizCountSelectionTestState.autoSelectCount = autoSelectCount;
  } else if (quizCountSelectionTestState.autoSelectCount === null) {
    quizCountSelectionTestState.autoSelectCount = 1;
  }

  render(
    <LocaleProvider initialLocale={locale}>
      <AuthSessionProvider user={testUser}>
        <SubscriptionProvider>
          <QuizStation
            mode={mode}
            initialLanguage={initialLanguage}
            initialPresentationMode={initialPresentationMode ?? undefined}
            normalQuestionType={normalQuestionType ?? null}
          />
        </SubscriptionProvider>
      </AuthSessionProvider>
    </LocaleProvider>,
  );
}

async function startChoiceQuiz() {
  fireEvent.click(screen.getByRole("button", { name: /English|İngilizce/i }));
  await screen.findByRole("heading", { name: testCard.term });
}
