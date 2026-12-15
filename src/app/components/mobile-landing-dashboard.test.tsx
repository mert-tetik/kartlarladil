import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileLandingDashboard } from "@/app/components/mobile-landing-dashboard";
import {
  LANDING_CARD_LANGUAGE_KEY,
  writeLandingCardLanguage,
} from "@/app/components/landing-card-language";
import { EMPTY_PROGRESS_STATS } from "@/features/progress/progress-stats";
import { VOCABULARY_CARDS } from "@/data/cards";
import { getLanguageDisplayName } from "@/i18n/labels";
import { LocaleProvider } from "@/i18n/locale-provider";
import type { InventoryCard, SubscriptionPlan } from "@/types/domain";
import {
  dispatchTutorialCardLayerClosed,
  dispatchTutorialCardLayerOpened,
} from "@/features/tutorial/tutorial-card-session";
import { useTutorialStore } from "@/features/tutorial/tutorial-store";
import { useLocalCardStudyStore } from "@/features/inventory/local-card-study";

const {
  addCardsMock,
  inventoryCardsMock,
  inventoryCloudLoadingMock,
  openLeaderboardMock,
  refreshEntitlementsMock,
  routerPushMock,
  searchParamsMock,
  subscriptionEntitlementsMock,
  subscriptionPlanMock,
  dayStreakOverlayMock,
  prepareQuizPoolMock,
  useLeaderboardDataMock,
} = vi.hoisted(() => ({
  addCardsMock: vi.fn(),
  inventoryCardsMock: { value: [] as InventoryCard[] },
  inventoryCloudLoadingMock: { value: false },
  openLeaderboardMock: vi.fn(),
  refreshEntitlementsMock: vi.fn(),
  routerPushMock: vi.fn(),
  searchParamsMock: { value: "" as string },
  subscriptionEntitlementsMock: {
    value: null as null | { effectivePlan: SubscriptionPlan },
  },
  subscriptionPlanMock: { value: "free" as SubscriptionPlan },
  dayStreakOverlayMock: {
    value: null as null | {
      snapshot: { currentStreak: number } | null;
      loading: boolean;
      isOpen: boolean;
      openDayStreak: () => void;
    },
  },
  prepareQuizPoolMock: vi.fn(),
  useLeaderboardDataMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    prefetch: vi.fn(),
    push: routerPushMock,
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(searchParamsMock.value),
}));

vi.mock("@/components/theme-provider", () => ({
  useTheme: () => ({ mode: "dark" }),
}));

vi.mock("@/features/auth/auth-client", () => ({
  useAuthSession: () => ({
    user: {
      id: "test-user",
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
    },
  }),
  useOptionalAuthSession: () => ({
    user: {
      profile: {
        quizResultMedals: 0,
      },
    },
  }),
  useRequireAuthAction: () => (action: () => void) => action(),
}));

vi.mock("@/features/progress/progress-client", () => ({
  useProgressStats: () => ({ stats: EMPTY_PROGRESS_STATS }),
}));

vi.mock("@/features/subscriptions/subscription-client", () => ({
  useSubscription: () => ({
    entitlements: subscriptionEntitlementsMock.value,
    isLoading: false,
    refreshEntitlements: refreshEntitlementsMock,
  }),
}));

vi.mock("@/features/leaderboard/use-leaderboard", () => ({
  useLeaderboardData: useLeaderboardDataMock,
}));

vi.mock("@/features/leaderboard/components/leaderboard-overlay-provider", () => ({
  useLeaderboardOverlay: () => ({ openLeaderboard: openLeaderboardMock }),
}));

vi.mock("@/app/components/mobile-day-streak-overlay-provider", () => ({
  useOptionalMobileDayStreakOverlay: () => dayStreakOverlayMock.value,
}));

vi.mock("@/features/inventory/inventory-store", () => {
  const useInventoryStore = Object.assign(
    (selector: (state: {
      cards: InventoryCard[];
      addCards: typeof addCardsMock;
      hydrated: boolean;
      cloudEnabled: boolean;
      cloudLoading: boolean;
      cloudLoadComplete: boolean;
      cloudError: string;
      ownerUserId: string | null;
      pendingCardIds: Set<string>;
      removeCard: () => Promise<void>;
    }) => unknown) =>
      selector({
        cards: inventoryCardsMock.value,
        addCards: addCardsMock,
        hydrated: true,
        cloudEnabled: true,
        cloudLoading: inventoryCloudLoadingMock.value,
        cloudLoadComplete: true,
        cloudError: "",
        ownerUserId: "test-user",
        pendingCardIds: new Set<string>(),
        removeCard: vi.fn(async () => {}),
      }),
    {
      getState: () => ({ cards: inventoryCardsMock.value }),
    },
  );

  return { useInventoryStore };
});

vi.mock("@/features/quiz/quiz-pool-preparation", () => ({
  prepareQuizPool: prepareQuizPoolMock,
}));

describe("MobileLandingDashboard language sync", () => {
  beforeEach(() => {
    useTutorialStore.setState({ active: false, completed: false, testMode: false });
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      value: vi.fn(),
    });
    window.localStorage.clear();
    useLocalCardStudyStore.setState({ cards: {}, learnedReviewIntroSeen: true });
    inventoryCardsMock.value = [];
    inventoryCloudLoadingMock.value = false;
    prepareQuizPoolMock.mockReset();
    prepareQuizPoolMock.mockResolvedValue({});
    addCardsMock.mockReset();
    addCardsMock.mockResolvedValue({
      ok: true,
      firstCardAdded: true,
      addedCardIds: ["starter-card"],
      remainingCardIds: [],
      limitReached: false,
    });
    subscriptionPlanMock.value = "free";
    subscriptionEntitlementsMock.value = { effectivePlan: subscriptionPlanMock.value };
    dayStreakOverlayMock.value = null;
    refreshEntitlementsMock.mockReset();
    refreshEntitlementsMock.mockImplementation(async () => ({
      effectivePlan: subscriptionPlanMock.value,
    }));
    routerPushMock.mockReset();
    openLeaderboardMock.mockReset();
    searchParamsMock.value = "";
    useLeaderboardDataMock.mockReturnValue({
      data: {
        viewer: {
          userId: "test-user",
          position: 17,
          displayName: "Test User",
          totalPoints: 420,
          leaderboardVisible: true,
        },
        entries: [],
        canViewLeaderboard: true,
      },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("defers quiz-pool preparation until the user starts learning", async () => {
    const card = VOCABULARY_CARDS.find((candidate) => candidate.language === "en")!;
    inventoryCardsMock.value = [{
      cardId: card.id,
      status: "active",
      correctCount: 0,
      addedAt: "2026-01-01T00:00:00.000Z",
    }];

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    expect(prepareQuizPoolMock).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole("button", { name: /öğrenmeye başla/i }));

    await waitFor(() => {
      expect(prepareQuizPoolMock).toHaveBeenCalledWith(expect.objectContaining({
        ownerScope: "test-user",
        language: "en",
        mode: "active",
        cards: inventoryCardsMock.value,
      }));
    });
    expect(screen.getByRole("button", { name: /öğrenmeye başla/i })).toHaveAttribute("aria-disabled", "false");
  });

  it("keeps the start-learning CTA available to the Vite offline allowlist", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    expect(document.querySelector('[data-tutorial-target="start-learning"]'))
      .toHaveAttribute("data-vite-offline-allow", "true");
  });

  it("opens the points leaderboard only from the landing points control", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    fireEvent.click(document.querySelector("[data-mobile-main-points]")!);
    expect(openLeaderboardMock).toHaveBeenCalledExactlyOnceWith("points");

    openLeaderboardMock.mockClear();
    fireEvent.click(document.querySelector("[data-rank-icon-button]")!);
    expect(openLeaderboardMock).not.toHaveBeenCalled();
  });

  it("counts only progressed learning cards and opens the active card center when clicked", () => {
    const cards = VOCABULARY_CARDS.filter((card) => card.language === "en").slice(0, 3);
    inventoryCardsMock.value = [
      { cardId: cards[0]!.id, status: "active", correctCount: 0, addedAt: "2026-01-01T00:00:00.000Z" },
      { cardId: cards[1]!.id, status: "active", correctCount: 1, addedAt: "2026-01-02T00:00:00.000Z" },
      { cardId: cards[2]!.id, status: "learned", correctCount: 2, addedAt: "2026-01-03T00:00:00.000Z" },
    ];

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    const statusRow = screen.getByText("Çalıştıkların").closest("[data-landing-inventory-status-row]");
    const workedBlock = statusRow?.querySelector('[data-landing-status-block="worked"]');
    expect(statusRow).toHaveClass("grid-cols-3");
    expect(statusRow?.querySelectorAll("[data-landing-status-block]")).toHaveLength(3);
    expect(workedBlock).toHaveTextContent("1");
    expect(workedBlock?.getAttribute("style")).toContain("color-mix");

    fireEvent.click(workedBlock!);

    expect(document.querySelector('[data-tutorial-target="landing-card-center"]')).toHaveAttribute("aria-expanded", "true");
    expect(document.querySelector("[data-mobile-card-filters]")).toBeInTheDocument();
  });

  it.each([
    ["random", "draw-cards"],
    ["custom", "custom-card"],
    ["groups", "card-groups"],
  ])("opens the %s card-add overlay from the empty-language card center", async (method, layer) => {
    const user = userEvent.setup();

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    await user.click(document.querySelector('[data-tutorial-target="landing-card-center"]')!);
    await waitFor(() => {
      expect(document.querySelector("[data-mobile-empty-language-actions]")).toBeInTheDocument();
    });

    await user.click(document.querySelector(`[data-empty-language-action="${method}"]`)!);

    await waitFor(() => {
      expect(document.querySelector(`[data-tutorial-layer="${layer}"][aria-hidden="false"]`)).toBeInTheDocument();
    }, { timeout: 10_000 });
  });

  it.each([
    ["random", "Rastgele kart çekerek ekle", "draw-cards"],
    ["custom", "Kelime aratarak ekle", "custom-card"],
    ["groups", "Kelime gruplarından topluca ekle", "card-groups"],
  ])("closes the empty learning menu before opening the %s card-add overlay", async (method, label, layer) => {
    const user = userEvent.setup();

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: /öğrenmeye başla/i }));
    const emptyLearningMenu = await screen.findByRole("dialog", { name: "Öğrenilecek kart yok" });
    expect(within(emptyLearningMenu).getByText("Koleksiyonuna kelimeler ekle")).toHaveClass("text-lg", "leading-7");
    await user.click(within(emptyLearningMenu).getByRole("button", { name: label }));

    await waitFor(() => {
      expect(document.querySelector(`[data-tutorial-layer="${layer}"][aria-hidden="false"]`)).toBeInTheDocument();
    }, { timeout: 10_000 });
    expect(emptyLearningMenu).toHaveAttribute("aria-hidden", "true");
    await waitFor(() => {
      expect(document.querySelector('[data-mobile-bottom-sheet][data-mobile-presentation="centered-dialog"]')).toBeNull();
    });
    expect(document.querySelector(`[data-empty-language-action="${method}"]`)).not.toBeInTheDocument();
  });

  it("does not prepare the quiz pool during landing while cloud inventory refresh is pending", async () => {
    const card = VOCABULARY_CARDS.find((candidate) => candidate.language === "en")!;
    inventoryCardsMock.value = [{
      cardId: card.id,
      status: "active",
      correctCount: 0,
      addedAt: "2026-01-01T00:00:00.000Z",
    }];
    inventoryCloudLoadingMock.value = true;

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    expect(prepareQuizPoolMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /\u00f6\u011frenmeye ba\u015fla/i })).toHaveAttribute("aria-disabled", "false");
  });

  it("keeps resolved cached counts and quiz access available while an old unresolved card refreshes", () => {
    const card = VOCABULARY_CARDS.find((candidate) => candidate.language === "en")!;
    inventoryCardsMock.value = [
      {
        cardId: card.id,
        status: "active",
        correctCount: 0,
        addedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        cardId: "custom:missing-card-definition",
        status: "active",
        correctCount: 0,
        addedAt: "2026-01-02T00:00:00.000Z",
      },
    ];
    inventoryCloudLoadingMock.value = true;

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    expect(screen.getByRole("button", { name: /\u00f6\u011frenmeye ba\u015fla/i })).toHaveAttribute("aria-disabled", "false");
    const statusRow = document.querySelector("[data-landing-inventory-status-row]");
    expect(statusRow?.querySelector('[data-landing-status-block="active"]')).toHaveTextContent("1");
    expect(statusRow?.querySelector('[data-landing-status-block="worked"]')).toHaveTextContent("0");
    expect(statusRow?.querySelector('[data-landing-status-block="learned"]')).toHaveTextContent("0");
    expect(statusRow).not.toHaveTextContent("…");
  });

  it("shows the current user's leaderboard position", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    expect(screen.getByText("Dünyada 17.")).toBeInTheDocument();
  });

  it.each([
    ["draw-cards", "draw-cards"],
    ["create-card", "custom-card"],
    ["card-groups", "card-groups"],
  ])("opens the %s action requested from the quiz continuation", async (action, tutorialLayer) => {
    searchParamsMock.value = `mission-action=${action}&language=de`;

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    await waitFor(() => {
      expect(document.querySelector(`[data-tutorial-layer="${tutorialLayer}"]`)).toBeInTheDocument();
    });
    expect(window.localStorage.getItem(LANDING_CARD_LANGUAGE_KEY)).toBe("de");
  });

  it("keeps the learned empty-deck menu closed in the normal flow", async () => {
    const user = userEvent.setup();
    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: /Tekrar Et/ }));
    const learnedMenu = await screen.findByRole("dialog", { name: "Öğrenilmiş kart yok" });
    await user.click(within(learnedMenu).getAllByRole("button", { name: "Kapat" }).at(-1)!);

    const closingMenu = document.querySelector('[data-mobile-bottom-sheet][data-mobile-presentation="centered-dialog"]');
    expect(closingMenu).toHaveAttribute("aria-hidden", "true");
    expect(closingMenu?.querySelector("[data-mobile-dialog-accent]")).toBeNull();

    await waitFor(() => {
      expect(document.querySelector('[data-mobile-bottom-sheet][data-mobile-presentation="centered-dialog"]')).toBeNull();
    });
  });

  it("silently loads the daily streak count without a spinner", () => {
    dayStreakOverlayMock.value = {
      snapshot: null,
      loading: true,
      isOpen: false,
      openDayStreak: vi.fn(),
    };

    const { rerender } = render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    const count = document.querySelector("[data-mobile-day-streak-count]");
    expect(count).toBeEmptyDOMElement();
    expect(count?.querySelector('[role="status"]')).not.toBeInTheDocument();

    dayStreakOverlayMock.value = {
      snapshot: { currentStreak: 5 },
      loading: true,
      isOpen: false,
      openDayStreak: vi.fn(),
    };

    rerender(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    expect(count).toHaveTextContent("5");
    expect(count?.querySelector('[role="status"]')).not.toBeInTheDocument();
  });

  it("keeps the landing language valid when any card-add action is clicked", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    for (const target of ["landing-draw-cards", "landing-create-card", "landing-card-groups"]) {
      const button = document.querySelector<HTMLButtonElement>(`[data-tutorial-target="${target}"]`);
      expect(button).not.toBeNull();
      fireEvent.click(button!);
    }

    const landingLanguageButton = document.querySelector<HTMLButtonElement>("[data-mobile-landing-card-language]");
    expect(landingLanguageButton).not.toBeNull();
    expect(within(landingLanguageButton!).getByText(getLanguageDisplayName("en", "tr"))).toBeInTheDocument();
  });

  it.each([
    { currentCount: 0, expectedAddCount: 3 },
    { currentCount: 1, expectedAddCount: 2 },
    { currentCount: 2, expectedAddCount: 1 },
    { currentCount: 3, expectedAddCount: 0 },
  ])("fills the tutorial deck from $currentCount active cards up to three", async ({ currentCount, expectedAddCount }) => {
    const starterCards = VOCABULARY_CARDS.filter((card) => card.language === "en" && card.tier === "A1");
    inventoryCardsMock.value = starterCards.slice(0, currentCount).map((card) => ({
      cardId: card.sourceKey,
      status: "active",
      correctCount: 0,
      addedAt: "2026-09-06T00:00:00.000Z",
    }));
    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    dispatchTutorialCardLayerOpened({ layer: "draw-cards", origin: { x: 10, y: 10 } });
    dispatchTutorialCardLayerClosed({ layer: "draw-cards" });

    if (expectedAddCount > 0) {
      await waitFor(() => expect(addCardsMock).toHaveBeenCalledOnce());
      expect(addCardsMock.mock.calls[0][0]).toHaveLength(expectedAddCount);
    } else {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      expect(addCardsMock).not.toHaveBeenCalled();
    }
  });

  it("randomly selects unowned A1 cards when filling the tutorial deck", async () => {
    const starterCards = VOCABULARY_CARDS.filter((card) => card.language === "en" && card.tier === "A1");
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0.99);

    try {
      render(
        <LocaleProvider initialLocale="tr">
          <MobileLandingDashboard />
        </LocaleProvider>,
      );
      dispatchTutorialCardLayerOpened({ layer: "draw-cards", origin: { x: 10, y: 10 } });
      dispatchTutorialCardLayerClosed({ layer: "draw-cards" });
    } finally {
      randomSpy.mockRestore();
    }

    await waitFor(() => expect(addCardsMock).toHaveBeenCalledOnce());
    const selectedIds = addCardsMock.mock.calls[0][0] as string[];
    expect(selectedIds).toHaveLength(3);
    expect(selectedIds).not.toEqual(starterCards.slice(0, 3).map((card) => card.sourceKey));
    expect(selectedIds.every((id) => starterCards.some((card) => card.sourceKey === id))).toBe(true);
    expect(new Set(selectedIds).size).toBe(3);
  });

  it("temporarily hides the how-to action on mobile", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    expect(document.querySelector("[data-mobile-landing-info-action]")).toHaveAttribute("hidden");
  });

  it("smoothly darkens the landing behind an opened gem menu", async () => {
    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    const gemButtons = document.querySelector("[data-mobile-gem-counters]")?.querySelectorAll("button");
    expect(gemButtons).toHaveLength(4);
    fireEvent.click(gemButtons![0]!);

    await screen.findByRole("dialog", { name: "Gem detayları" });
    await waitFor(() => {
      const backdrop = document.querySelector("[data-mobile-gem-details-backdrop]");
      expect(backdrop).toHaveClass("bg-black/60", "transition-opacity", "duration-500", "opacity-100");
    });
  });

  it("smoothly darkens the landing behind an opened medal menu", async () => {
    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    const counterButtons = document.querySelector("[data-mobile-gem-counters]")?.querySelectorAll("button");
    expect(counterButtons).toHaveLength(4);
    fireEvent.click(counterButtons![3]!);

    await screen.findByRole("dialog", { name: "Madalyaların detayları" });
    await waitFor(() => {
      const backdrop = document.querySelector("[data-mobile-medal-details-backdrop]");
      expect(backdrop).toHaveClass("bg-black/60", "transition-opacity", "duration-500", "opacity-100");
    });
  });

  it("expands the card center before enabling landing scroll", async () => {
    const user = userEvent.setup();

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    const dashboard = document.querySelector("[data-mobile-landing-dashboard]");
    expect(dashboard).toHaveClass("overflow-y-hidden");
    expect(document.querySelector('[data-tutorial-target="rank-info"]')).toHaveClass("isolate", "overflow-hidden");
    expect(screen.queryByRole("button", { name: "T\u00fcm Kartlar" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Kartlar" }));

    expect(dashboard).toHaveClass("overflow-y-auto");
    expect(screen.getByRole("button", { name: "T\u00fcm Kartlar" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Kartlar" }));

    expect(dashboard).toHaveClass("overflow-y-hidden");
    expect(screen.queryByRole("button", { name: "T\u00fcm Kartlar" })).not.toBeInTheDocument();
  });

  it("locks user scrolling during the tutorial but preserves programmatic scrolling", async () => {
    useTutorialStore.setState({ active: true, completed: false, testMode: false });
    const user = userEvent.setup();

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    const dashboard = document.querySelector<HTMLElement>("[data-mobile-landing-dashboard]");
    expect(dashboard).toHaveAttribute("data-tutorial-scroll-locked", "true");
    expect(dashboard).toHaveClass("overflow-y-hidden");

    await user.click(screen.getByRole("button", { name: "Kartlar" }));

    expect(dashboard).toHaveClass("overflow-y-hidden");
    await waitFor(() => {
      expect(dashboard?.scrollTo).toHaveBeenCalledWith({
        top: expect.any(Number),
        behavior: "smooth",
      });
    });

    act(() => useTutorialStore.getState().complete());

    expect(dashboard).not.toHaveAttribute("data-tutorial-scroll-locked");
    expect(dashboard).toHaveClass("overflow-y-auto");
  });

  it("updates the visible card language when onboarding writes a new landing language", async () => {
    window.localStorage.setItem(LANDING_CARD_LANGUAGE_KEY, "ko");

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    const landingLanguageButton = document.querySelector<HTMLButtonElement>("[data-mobile-landing-card-language]");
    expect(landingLanguageButton).not.toBeNull();
    expect(within(landingLanguageButton!).getByText(getLanguageDisplayName("ko", "tr"))).toBeInTheDocument();

    act(() => {
      writeLandingCardLanguage("en");
    });

    await waitFor(() => {
      expect(within(landingLanguageButton!).getByText(getLanguageDisplayName("en", "tr"))).toBeInTheDocument();
    });
    expect(within(landingLanguageButton!).queryByText(getLanguageDisplayName("ko", "tr"))).not.toBeInTheDocument();
  });

  it("shows the draw pointer after switching from a populated language to an empty language", async () => {
    const user = userEvent.setup();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 10,
      y: 10,
      top: 10,
      left: 10,
      right: 50,
      bottom: 50,
      width: 40,
      height: 40,
      toJSON: () => ({}),
    } as DOMRect);
    const englishCard = VOCABULARY_CARDS.find((card) => card.language === "en")!;
    inventoryCardsMock.value = [{
      cardId: englishCard.id,
      status: "active",
      correctCount: 0,
      addedAt: "2026-07-12T00:00:00.000Z",
    }];

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    expect(screen.queryByTestId("mobile-empty-deck-pointer")).not.toBeInTheDocument();

    const languageButton = document.querySelector<HTMLButtonElement>("[data-mobile-landing-card-language]");
    expect(languageButton).not.toBeNull();
    await user.click(languageButton!);
    await user.click(await screen.findByRole("button", { name: /Fran/ }));

    await waitFor(() => {
      expect(screen.getByTestId("mobile-empty-deck-pointer")).toBeInTheDocument();
    });
  });

  it("opens the subscription dialog for free users reviewing learned cards", async () => {
    const user = userEvent.setup();
    const englishCard = VOCABULARY_CARDS.find((card) => card.language === "en")!;
    inventoryCardsMock.value = [{
      cardId: englishCard.id,
      status: "learned",
      correctCount: 4,
      addedAt: "2026-07-12T00:00:00.000Z",
      learnedAt: "2026-07-12T01:00:00.000Z",
    }];

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Öğrenilenleri Tekrar Et" }));

    expect(await screen.findByRole("heading", { name: /abonelik gerekli/i })).toBeInTheDocument();
    expect(refreshEntitlementsMock).not.toHaveBeenCalled();
    expect(routerPushMock).not.toHaveBeenCalledWith(expect.stringContaining("mode=learned"));
  });

  it("shows the local learned-review introduction on the first tap and gates only after Start", async () => {
    const user = userEvent.setup();
    const englishCard = VOCABULARY_CARDS.find((card) => card.language === "en")!;
    useLocalCardStudyStore.setState({ cards: {}, learnedReviewIntroSeen: false });
    inventoryCardsMock.value = [{
      cardId: englishCard.id,
      status: "learned",
      correctCount: 4,
      addedAt: "2026-07-12T00:00:00.000Z",
      learnedAt: "2026-07-12T01:00:00.000Z",
    }];

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    await user.click(document.querySelector<HTMLButtonElement>('[data-tutorial-target="repeat-learned"]')!);
    await waitFor(() => expect(document.querySelector("[data-learned-review-intro-step='1']")).not.toBeNull());
    expect(routerPushMock).not.toHaveBeenCalledWith(expect.stringContaining("mode=learned"));
    expect(useLocalCardStudyStore.getState().learnedReviewIntroSeen).toBe(true);

    await user.click(screen.getByRole("button", { name: "Devam" }));
    await user.click(screen.getByRole("button", { name: "Devam" }));
    await user.click(screen.getByTestId("learned-review-intro-start"));

    expect(await screen.findByRole("heading", { name: /abonelik gerekli/i })).toBeInTheDocument();
    expect(routerPushMock).not.toHaveBeenCalledWith(expect.stringContaining("mode=learned"));
  });

  it("shows the free-plan restriction after the first-use tutorial even without learned cards", async () => {
    const user = userEvent.setup();
    useLocalCardStudyStore.setState({ cards: {}, learnedReviewIntroSeen: false });
    inventoryCardsMock.value = [];

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    await user.click(document.querySelector<HTMLButtonElement>('[data-tutorial-target="repeat-learned"]')!);
    await waitFor(() => expect(document.querySelector("[data-learned-review-intro-step='1']")).not.toBeNull());
    await user.click(screen.getByTestId("learned-review-intro-continue"));
    await user.click(screen.getByTestId("learned-review-intro-continue"));
    await user.click(screen.getByTestId("learned-review-intro-start"));

    expect(await screen.findByRole("heading", { name: /abonelik gerekli/i })).toBeInTheDocument();
    expect(routerPushMock).not.toHaveBeenCalledWith(expect.stringContaining("mode=learned"));
  });

  it("starts learned-card review for paid users", async () => {
    const user = userEvent.setup();
    const englishCard = VOCABULARY_CARDS.find((card) => card.language === "en")!;
    subscriptionPlanMock.value = "basic";
    subscriptionEntitlementsMock.value = { effectivePlan: subscriptionPlanMock.value };
    inventoryCardsMock.value = [{
      cardId: englishCard.id,
      status: "learned",
      correctCount: 4,
      addedAt: "2026-07-12T00:00:00.000Z",
      learnedAt: "2026-07-12T01:00:00.000Z",
    }];

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Öğrenilenleri Tekrar Et" }));

    await waitFor(() => {
      expect(routerPushMock).toHaveBeenCalledWith("/learn?mode=learned&language=en");
    });
  });

  it("starts learned-card review for a paid user only after the first-use steps finish", async () => {
    const user = userEvent.setup();
    const englishCard = VOCABULARY_CARDS.find((card) => card.language === "en")!;
    subscriptionPlanMock.value = "basic";
    subscriptionEntitlementsMock.value = { effectivePlan: subscriptionPlanMock.value };
    useLocalCardStudyStore.setState({ cards: {}, learnedReviewIntroSeen: false });
    inventoryCardsMock.value = [{
      cardId: englishCard.id,
      status: "learned",
      correctCount: 4,
      addedAt: "2026-07-12T00:00:00.000Z",
      learnedAt: "2026-07-12T01:00:00.000Z",
    }];

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    await user.click(document.querySelector<HTMLButtonElement>('[data-tutorial-target="repeat-learned"]')!);
    expect(routerPushMock).not.toHaveBeenCalledWith(expect.stringContaining("mode=learned"));
    await waitFor(() => expect(document.querySelector("[data-learned-review-intro-step='1']")).not.toBeNull());
    await user.click(screen.getByTestId("learned-review-intro-continue"));
    await user.click(screen.getByTestId("learned-review-intro-continue"));
    await user.click(screen.getByTestId("learned-review-intro-start"));

    await waitFor(() => {
      expect(routerPushMock).toHaveBeenCalledWith("/learn?mode=learned&language=en");
    });
  });

  it("waits for the first entitlement load when there is no cached snapshot", async () => {
    const user = userEvent.setup();
    const englishCard = VOCABULARY_CARDS.find((card) => card.language === "en")!;
    subscriptionPlanMock.value = "basic";
    subscriptionEntitlementsMock.value = null;
    refreshEntitlementsMock.mockResolvedValue({ effectivePlan: "free" });
    inventoryCardsMock.value = [{
      cardId: englishCard.id,
      status: "learned",
      correctCount: 4,
      addedAt: "2026-07-12T00:00:00.000Z",
      learnedAt: "2026-07-12T01:00:00.000Z",
    }];

    render(
      <LocaleProvider initialLocale="tr">
        <MobileLandingDashboard />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Öğrenilenleri Tekrar Et" }));

    expect(await screen.findByRole("heading", { name: /abonelik gerekli/i })).toBeInTheDocument();
    expect(routerPushMock).not.toHaveBeenCalledWith(expect.stringContaining("mode=learned"));
  });
});
