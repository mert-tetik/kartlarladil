import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VOCABULARY_CARDS } from "@/data/cards";
import { AuthSessionProvider } from "@/features/auth/auth-client";
import { CelebrationView } from "@/features/quiz/components/quiz-station";
import { LocaleProvider } from "@/i18n/locale-provider";

const scatterState = vi.hoisted(() => ({
  fastForwardSignal: 0,
  onPointsArrive: null as null | ((awardedTotal: number) => void),
  onPointsComplete: null as null | (() => void),
}));

vi.mock("@/features/progress/components/reward-scatter", async () => {
  const React = await import("react");

  return {
    RewardScatter: (props: {
      fastForwardSignal?: number;
      onPointsArrive?: (awardedTotal: number) => void;
      onPointsComplete?: () => void;
    }) => {
      scatterState.fastForwardSignal = props.fastForwardSignal ?? 0;
      scatterState.onPointsArrive = props.onPointsArrive ?? null;
      scatterState.onPointsComplete = props.onPointsComplete ?? null;
      return React.createElement("div", {
        "data-testid": "learned-card-reward-scatter",
        "data-fast-forward-signal": scatterState.fastForwardSignal,
      });
    },
  };
});

vi.mock("@/features/progress/progress-client", () => ({
  useProgressStats: () => ({ refreshStats: vi.fn() }),
}));

const learnedCard = VOCABULARY_CARDS.find(
  (card) => card.language === "en" && card.englishKey === "apple",
)!;

function renderCelebration(onContinue = vi.fn()) {
  const view = render(
    <LocaleProvider initialLocale="en">
      <AuthSessionProvider user={null}>
        <CelebrationView card={learnedCard} basePoints={100} onContinue={onContinue} />
      </AuthSessionProvider>
    </LocaleProvider>,
  );

  return { ...view, onContinue };
}

function tap(element: HTMLElement) {
  fireEvent.click(element);
}

function doubleTap(element: HTMLElement) {
  tap(element);
  act(() => vi.advanceTimersByTime(100));
  tap(element);
}

function completePointScatter() {
  act(() => {
    scatterState.onPointsArrive?.(50);
    scatterState.onPointsComplete?.();
  });
  act(() => vi.advanceTimersByTime(500));
}

describe("learned-card celebration fast-forward", () => {
  beforeEach(() => {
    scatterState.fastForwardSignal = 0;
    scatterState.onPointsArrive = null;
    scatterState.onPointsComplete = null;
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("fast-forwards the reward scatter, waits on the celebration, then continues on a second double tap", () => {
    const { onContinue } = renderCelebration();
    const surface = document.querySelector<HTMLElement>("[data-quiz-celebration]")!;

    tap(surface);
    doubleTap(surface);

    expect(scatterState.fastForwardSignal).toBe(1);
    expect(surface).toHaveAttribute("data-quiz-celebration-fast-forwarded", "true");

    completePointScatter();
    expect(onContinue).not.toHaveBeenCalled();

    doubleTap(surface);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("queues the second double tap until the reward scatter and HUD pulse finish", () => {
    const { onContinue } = renderCelebration();
    const surface = document.querySelector<HTMLElement>("[data-quiz-celebration]")!;

    tap(surface);
    doubleTap(surface);
    doubleTap(surface);

    expect(scatterState.fastForwardSignal).toBe(1);
    expect(onContinue).not.toHaveBeenCalled();

    completePointScatter();
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("keeps the existing automatic transition when the reward is not fast-forwarded", () => {
    const { onContinue } = renderCelebration();
    const surface = document.querySelector<HTMLElement>("[data-quiz-celebration]")!;

    tap(surface);
    completePointScatter();

    expect(scatterState.fastForwardSignal).toBe(0);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });
});
