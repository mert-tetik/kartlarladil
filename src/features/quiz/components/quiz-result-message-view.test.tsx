import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { VOCABULARY_CARDS } from "@/data/cards";
import { QuizResultMessageView } from "@/features/quiz/components/quiz-result-message-view";
import { LocaleProvider } from "@/i18n/locale-provider";
import { playSoundEffect } from "@/lib/sound-effects";
import { vibrate } from "@/lib/vibration";
import { formatSuperWaterUppercaseText } from "@/lib/super-water";
import type { VocabularyCard } from "@/types/domain";

vi.mock("@/lib/sound-effects", () => ({ playSoundEffect: vi.fn() }));
vi.mock("@/lib/vibration", () => ({ vibrate: vi.fn() }));
vi.mock("@/features/quiz/components/quiz-achievement-card-section", () => ({
  AchievementCardSection: ({ title, tone }: { title: string; tone: string }) => (
    <h2 data-testid={`achievement-${tone}`}>{title}</h2>
  ),
}));

function renderResultView(
  onResultActionPress?: () => void,
  learnedCards: readonly VocabularyCard[] = [],
  advancedCards: readonly VocabularyCard[] = [],
  initialLocale: "en" | "tr" = "en",
) {
  return render(
    <LocaleProvider initialLocale={initialLocale}>
      <QuizResultMessageView
        onComplete={vi.fn()}
        onResultActionPress={onResultActionPress}
        learnedCards={learnedCards}
        advancedCards={advancedCards}
      />
    </LocaleProvider>,
  );
}

describe("QuizResultMessageView continue action feedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows learned and level-up counts even when both are zero", () => {
    renderResultView();

    expect(screen.getByTestId("achievement-learned")).toHaveTextContent("Learned cards:");
    expect(screen.getByTestId("achievement-advanced")).toHaveTextContent("Level-up cards:");
    expect(screen.getByText("YOU LEARNED 0 CARDS")).toBeInTheDocument();
    expect(screen.getByText("0 CARDS LEVELLED UP")).toBeInTheDocument();
  });

  it("uses the actual learned and level-up card counts", () => {
    const card = VOCABULARY_CARDS[0];
    renderResultView(undefined, [card, card], [card, card, card]);

    expect(screen.getByTestId("achievement-learned")).toHaveTextContent("Learned cards:");
    expect(screen.getByTestId("achievement-advanced")).toHaveTextContent("Level-up cards:");
    expect(screen.getByText("YOU LEARNED 2 CARDS")).toBeInTheDocument();
    expect(screen.getByText("3 CARDS LEVELLED UP")).toBeInTheDocument();
  });

  it("shows the four requested labels and count copies in Turkish", () => {
    const card = VOCABULARY_CARDS[0];
    renderResultView(undefined, [card, card], [card, card, card], "tr");

    expect(screen.getByTestId("achievement-learned")).toHaveTextContent("Öğrenilen kartlar:");
    expect(screen.getByTestId("achievement-advanced")).toHaveTextContent("Seviye atlayan kartlar:");
    expect(screen.getByTestId("quiz-result-count-summary")).toBeInTheDocument();
    expect(screen.getByText(formatSuperWaterUppercaseText("tr", "2 kart öğrendin"))).toBeInTheDocument();
    expect(screen.getByText(formatSuperWaterUppercaseText("tr", "3 kart seviye atladı"))).toBeInTheDocument();
    expect(document.querySelectorAll("[data-quiz-result-count-copy]")).toHaveLength(2);
  });

  it("plays the shared result-action sound callback and a firm phone vibration once", async () => {
    const onResultActionPress = vi.fn();
    const { container } = renderResultView(onResultActionPress);

    const continueButton = container.querySelector<HTMLButtonElement>("[data-quiz-result-message-continue]")!;
    expect(container.querySelector("[data-quiz-result-message-view]"))
      .toHaveAttribute("data-quiz-end-triple-tap-screen");
    expect(continueButton).toHaveAttribute("data-quiz-end-continue");
    await waitFor(() => expect(continueButton).toBeEnabled());
    fireEvent.click(continueButton);
    fireEvent.click(continueButton);

    expect(onResultActionPress).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledExactlyOnceWith("firm-tap");
    expect(playSoundEffect).not.toHaveBeenCalled();
  });

  it("plays the fallback result-action sound and firm vibration when no callback is supplied", async () => {
    const { container } = renderResultView();

    const continueButton = container.querySelector<HTMLButtonElement>("[data-quiz-result-message-continue]")!;
    await waitFor(() => expect(continueButton).toBeEnabled());
    fireEvent.click(continueButton);

    expect(playSoundEffect).toHaveBeenCalledExactlyOnceWith("result-action-press");
    expect(vibrate).toHaveBeenCalledExactlyOnceWith("firm-tap");
  });
});
