import { fireEvent, render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/i18n/locale-provider";
import { BonusQuestionView, BonusRewardHud, EasyLearningMatchingView } from "@/features/quiz/components/bonus-question-view";
import { speakCardTerm } from "@/features/cards/card-speech";
import { playSoundEffect } from "@/lib/sound-effects";
import { vibrate } from "@/lib/vibration";

vi.mock("@/features/cards/card-speech", () => ({
  speakCardTerm: vi.fn(),
}));

vi.mock("@/lib/sound-effects", () => ({
  playSoundEffect: vi.fn(),
}));

vi.mock("@/lib/vibration", () => ({
  vibrate: vi.fn(),
}));

describe("BonusQuestionView", () => {
  const matchingQuestion = {
    kind: "matching" as const,
    pairs: [
      { id: "a", cardId: "card-a", term: "apple", meaning: "elma" },
      { id: "b", cardId: "card-b", term: "book", meaning: "kitap" },
      { id: "c", cardId: "card-c", term: "chair", meaning: "sandalye" },
      { id: "d", cardId: "card-d", term: "door", meaning: "kapı" },
    ],
    terms: [
      { id: "a", cardId: "card-a", term: "apple", meaning: "elma" },
      { id: "b", cardId: "card-b", term: "book", meaning: "kitap" },
      { id: "c", cardId: "card-c", term: "chair", meaning: "sandalye" },
      { id: "d", cardId: "card-d", term: "door", meaning: "kapı" },
    ],
    meanings: [
      { id: "a", cardId: "card-a", term: "apple", meaning: "elma" },
      { id: "b", cardId: "card-b", term: "book", meaning: "kitap" },
      { id: "c", cardId: "card-c", term: "chair", meaning: "sandalye" },
      { id: "d", cardId: "card-d", term: "door", meaning: "kapı" },
    ],
  };

  it("uses the horizontal quiz entrance without stacking a screen-pop transform", () => {
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <EasyLearningMatchingView
          question={matchingQuestion}
          language="en"
          enterWithCss
          onComplete={vi.fn()}
        />
      </LocaleProvider>,
    );

    const screen = container.querySelector("[data-easy-learning-matching-screen]");
    expect(screen).toHaveClass("quiz-flow-enter-right");
    expect(screen).not.toHaveClass("animate-screen-pop");
  });

  it("keeps a wrong easy-learning match wrong while allowing the remaining cards to finish", async () => {
    const question = {
      ...matchingQuestion,
      pairs: [
        ...matchingQuestion.pairs,
        { id: "e", cardId: "card-e", term: "egg", meaning: "yumurta" },
      ],
      terms: [
        ...matchingQuestion.terms,
        { id: "e", cardId: "card-e", term: "egg", meaning: "yumurta" },
      ],
      meanings: [
        ...matchingQuestion.meanings,
        { id: "e", cardId: "card-e", term: "egg", meaning: "yumurta" },
      ],
    };
    const onComplete = vi.fn();
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <EasyLearningMatchingView question={question} language="en" onComplete={onComplete} />
      </LocaleProvider>,
    );

    fireEvent.click(container.querySelector('[data-bonus-term="a"]')!);
    fireEvent.click(container.querySelector('[data-bonus-meaning="b"]')!);
    expect(container.querySelector('[data-bonus-term="a"]')).toBeDisabled();
    await waitFor(() => expect(container.querySelector('[data-bonus-meaning="b"]')).not.toBeDisabled());
    expect(container.querySelector('[data-bonus-term="a"]')).toHaveAttribute("data-bonus-result", "incorrect-revealed");

    for (const id of ["b", "c", "d", "e"]) {
      fireEvent.click(container.querySelector(`[data-bonus-term="${id}"]`)!);
      fireEvent.click(container.querySelector(`[data-bonus-meaning="${id}"]`)!);
    }

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(onComplete.mock.calls[0]?.[0]).toEqual(expect.arrayContaining([
      expect.objectContaining({ termId: "a", meaningId: "b", correct: false }),
      expect.objectContaining({ termId: "b", meaningId: "b", correct: true }),
    ]));
  });

  it("does not show the reward HUD before the bonus reward is ready", () => {
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={matchingQuestion}
          showingAnswer
          answerAccepted
          totalPoints={42}
          rewardReady={false}
          showPointFlight={false}
          onSubmit={vi.fn()}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    expect(container.querySelector("[data-bonus-reward-hud]")).not.toBeInTheDocument();
    expect(container.querySelector("[data-bonus-reward-source]")).toHaveAttribute("data-bonus-reward-source-state", "idle");
    expect(container.querySelector("[data-bonus-reward-source] img")).not.toHaveClass("animate-bonus-reward-source-exit");
  });

  it("slides the reward reveal in from the right as the bonus question exits left", () => {
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={matchingQuestion}
          showingAnswer
          answerAccepted
          rewardReady
          showPointFlight={false}
          rewardRevealVisible
          onSubmit={vi.fn()}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    expect(container.querySelector(".quiz-flow-exit-left")).toBeInTheDocument();
    expect(document.body.querySelector("[data-bonus-reward-reveal]"))
      .toHaveClass("quiz-flow-enter-right");
  });

  it("slides the bonus reward HUD left while it exits", () => {
    render(
      <LocaleProvider initialLocale="en">
        <BonusRewardHud
          totalPoints={42}
          scorePulse={0}
          gemBalances={{ blue: 2, green: 1, purple: 0 }}
          exiting
        />
      </LocaleProvider>,
    );

    const hudLayer = document.body.querySelector("[data-bonus-reward-hud-layer]");
    expect(hudLayer).toHaveClass("quiz-flow-exit-left");
    expect(hudLayer).toHaveAttribute("data-bonus-reward-hud-exiting", "true");
    expect(hudLayer?.querySelector("[data-bonus-reward-score]")).toBeInTheDocument();
    expect(hudLayer?.querySelector('[data-reward-gem-hud-role="reward"]')).toBeInTheDocument();
  });

  it("bursts rewards and plays the loot sound with one heavy haptic on collection", () => {
    render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={matchingQuestion}
          showingAnswer
          answerAccepted
          rewardReady
          rewardRevealVisible
          onSubmit={vi.fn()}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    const reveal = document.body.querySelector<HTMLElement>("[data-bonus-reward-reveal]");
    expect(document.body.querySelector("[data-bonus-reward-burst]")).not.toBeInTheDocument();
    expect(reveal).toHaveAttribute("data-no-tap-vibrate");
    vi.mocked(playSoundEffect).mockClear();
    vi.mocked(vibrate).mockClear();
    fireEvent.pointerDown(reveal!);
    fireEvent.click(reveal!);

    const burst = document.body.querySelector("[data-bonus-reward-burst]");
    expect(burst?.querySelectorAll('[data-bonus-reward-burst-particle="points"]')).toHaveLength(24);
    expect(burst?.querySelectorAll('[data-bonus-reward-burst-particle="gem"]')).toHaveLength(12);
    expect(playSoundEffect).toHaveBeenCalledTimes(1);
    expect(playSoundEffect).toHaveBeenCalledWith("bonus-reward-loot");
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith("bonus-reward-loot");
  });

  it("starts the source exit and keeps the reward HUD anchored to the source slot", () => {
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={matchingQuestion}
          showingAnswer
          answerAccepted
          rewardReady
          showPointFlight={false}
          gemRewards={[{ type: "blue", amount: 2 }]}
          gemBalances={{ blue: 4, green: 0, purple: 0 }}
          onSubmit={vi.fn()}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    const source = container.querySelector("[data-bonus-reward-source]");
    const sourceImage = source?.querySelector("img");
    const rewardHud = source?.querySelector("[data-bonus-reward-hud]");

    expect(source).toHaveAttribute("data-bonus-reward-source-state", "exiting");
    expect(sourceImage).toHaveClass("animate-bonus-reward-source-exit");
    expect(rewardHud).toBeInTheDocument();
    expect(rewardHud).toHaveClass("absolute");
    expect(rewardHud?.parentElement).toBe(source);
    expect(container.querySelector("[data-bonus-reward-score]")).toHaveTextContent("0");
    expect(container.querySelectorAll("[data-reward-gem-target]")).toHaveLength(3);
  });

  it("keeps the reward visible until the server confirms which rewards should fly", () => {
    const props = {
      question: matchingQuestion,
      showingAnswer: true,
      answerAccepted: true,
      rewardRevealVisible: true,
      gemRewards: [] as Array<{ type: "blue" | "green" | "purple"; amount: number }>,
      onSubmit: vi.fn(),
      onSkip: vi.fn(),
      onNext: vi.fn(),
    };
    const { rerender } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView {...props} rewardReady={false} showPointFlight={false} />
      </LocaleProvider>,
    );

    fireEvent.pointerDown(document.body.querySelector("[data-bonus-reward-reveal]")!);
    expect(document.body.querySelector("[data-bonus-reward-source]"))
      .toHaveAttribute("data-bonus-reward-source-state", "idle");
    expect(document.body.querySelector("[data-bonus-reward-hud]")).not.toBeInTheDocument();

    rerender(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView {...props} rewardReady showPointFlight={false} />
      </LocaleProvider>,
    );
    expect(document.body.querySelector("[data-bonus-reward-source]"))
      .toHaveAttribute("data-bonus-reward-source-state", "idle");
    expect(document.body.querySelector("[data-bonus-reward-hud]")).not.toBeInTheDocument();

    rerender(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView {...props} rewardReady showPointFlight />
      </LocaleProvider>,
    );
    expect(document.body.querySelector("[data-bonus-reward-source]"))
      .toHaveAttribute("data-bonus-reward-source-state", "exiting");
    expect(document.body.querySelector("[data-bonus-reward-hud]")).toBeInTheDocument();
  });

  it("mounts the point flight icons after reward geometry is available", async () => {
    const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute("data-bonus-reward-source")) return { left: 120, top: 240, width: 160, height: 104 } as DOMRect;
      if (this.hasAttribute("data-quiz-total-score")) return { left: 20, top: 20, width: 100, height: 40 } as DOMRect;
      if (this.hasAttribute("data-bonus-reward-score")) return { left: 600, top: 32, width: 120, height: 48 } as DOMRect;
      if (this.hasAttribute("data-bonus-reward-flight-source")) return { left: 399.5, top: 899.5, width: 1, height: 1 } as DOMRect;
      return { left: 0, top: 0, width: 0, height: 0 } as DOMRect;
    });

    try {
      render(
        <StrictMode>
          <LocaleProvider initialLocale="en">
            <div data-quiz-total-score />
            <BonusQuestionView
              question={matchingQuestion}
              showingAnswer
              answerAccepted
              rewardReady
              showPointFlight
              gemRewards={[]}
              onSubmit={vi.fn()}
              onSkip={vi.fn()}
              onNext={vi.fn()}
            />
          </LocaleProvider>
        </StrictMode>,
      );

      await waitFor(() => {
        expect(document.body.querySelectorAll(".animate-quiz-score-icon-flight").length).toBeGreaterThan(0);
      });
      expect(document.body.querySelector("[data-bonus-reward-flight-source]")).toBeInTheDocument();
      expect(document.body.querySelector(".animate-quiz-score-icon-flight"))
        .toHaveStyle({ "--score-flight-start-x": "400px", "--score-flight-start-y": "900px" });
      expect(document.body.querySelector(".animate-quiz-score-icon-flight"))
        .toHaveStyle({ "--score-flight-target-x": "660px", "--score-flight-target-y": "56px" });
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("animates both buttons when a pair is formed", async () => {
    const onSubmit = vi.fn();
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={matchingQuestion}
          showingAnswer={false}
          answerAccepted={null}
          onSubmit={onSubmit}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    const term = (id: string) => container.querySelector<HTMLButtonElement>(`[data-bonus-term="${id}"]`)!;
    const meaning = (id: string) => container.querySelector<HTMLButtonElement>(`[data-bonus-meaning="${id}"]`)!;

    fireEvent.click(meaning("a"));
    expect(meaning("a")).not.toHaveClass("ring-2", "ring-brand");
    expect(meaning("a").getAttribute("style")).toContain("border-color: var(--brand)");
    expect(term("a")).not.toHaveClass("ring-2", "ring-brand");
    fireEvent.click(meaning("b"));
    expect(meaning("a")).not.toHaveClass("ring-2", "ring-brand");
    expect(meaning("b")).not.toHaveClass("ring-2", "ring-brand");
    expect(meaning("b").getAttribute("style")).toContain("border-color: var(--brand)");
    expect(term("b")).not.toHaveClass("ring-2", "ring-brand");
    fireEvent.click(term("a"));
    await waitFor(() => {
      expect(term("a")).toHaveClass("animate-bonus-matching-pair-confirm");
      expect(meaning("b")).toHaveClass("animate-bonus-matching-pair-confirm");
      expect(term("b")).not.toHaveClass("animate-bonus-matching-pair-confirm");
    });
    expect(speakCardTerm).toHaveBeenCalledWith("apple", "en");
    expect(playSoundEffect).toHaveBeenCalledWith("bonus-select");

    fireEvent.click(meaning("a"));
    fireEvent.click(term("a"));
    fireEvent.click(meaning("b"));
    fireEvent.click(term("b"));
    fireEvent.click(meaning("c"));
    fireEvent.click(term("c"));
    fireEvent.click(meaning("d"));
    fireEvent.click(term("d"));

    fireEvent.click(container.querySelector<HTMLButtonElement>("[data-bonus-check]")!);
    expect(onSubmit).toHaveBeenCalledWith("matching", true);
  });

  it("uses a light vibration for selection and a stronger vibration for correct or incorrect matches", () => {
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={matchingQuestion}
          showingAnswer={false}
          answerAccepted={null}
          onSubmit={vi.fn()}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    const term = (id: string) => container.querySelector<HTMLButtonElement>(`[data-bonus-term="${id}"]`)!;
    const meaning = (id: string) => container.querySelector<HTMLButtonElement>(`[data-bonus-meaning="${id}"]`)!;

    fireEvent.click(term("a"));
    expect(vibrate).toHaveBeenLastCalledWith("tap");

    vi.mocked(vibrate).mockClear();
    fireEvent.click(meaning("a"));
    expect(vibrate).toHaveBeenLastCalledWith("correct");

    vi.mocked(vibrate).mockClear();
    fireEvent.click(term("b"));
    expect(vibrate).toHaveBeenLastCalledWith("tap");

    vi.mocked(vibrate).mockClear();
    fireEvent.click(meaning("c"));
    expect(vibrate).toHaveBeenLastCalledWith("incorrect");
  });

  it("colors matching buttons by correctness after checking", async () => {
    const { container, rerender } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={matchingQuestion}
          showingAnswer={false}
          answerAccepted={null}
          onSubmit={vi.fn()}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    const term = (id: string) => container.querySelector<HTMLButtonElement>(`[data-bonus-term="${id}"]`)!;
    const meaning = (id: string) => container.querySelector<HTMLButtonElement>(`[data-bonus-meaning="${id}"]`)!;

    fireEvent.click(term("a"));
    fireEvent.click(meaning("b"));
    fireEvent.click(term("b"));
    fireEvent.click(meaning("a"));
    fireEvent.click(term("c"));
    fireEvent.click(meaning("c"));
    fireEvent.click(term("d"));
    fireEvent.click(meaning("d"));

    rerender(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={matchingQuestion}
          showingAnswer
          answerAccepted={false}
          onSubmit={vi.fn()}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    await waitFor(() => {
      expect(term("a")).toHaveAttribute("data-bonus-result", "incorrect");
      expect(meaning("b")).toHaveAttribute("data-bonus-result", "incorrect");
      expect(term("c")).toHaveAttribute("data-bonus-result", "correct");
      expect(meaning("c")).toHaveAttribute("data-bonus-result", "correct");
    });

    expect(container.querySelector("[data-bonus-matching-connections]")).not.toBeInTheDocument();
    expect(term("a")).toHaveAttribute("data-bonus-result", "incorrect");
    expect(term("a")).toHaveTextContent("(elma)");
    expect(term("a").querySelector('[data-bonus-correct-answer="a"]')).toHaveAttribute("aria-hidden", "false");
    expect(term("c").querySelector('[data-bonus-correct-answer="c"]')).toHaveAttribute("aria-hidden", "true");
    expect(term("a")).toHaveClass("h-14");
  });

  it("allows a matching pair to be replaced before checking", () => {
    const onSubmit = vi.fn();
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={{
            kind: "matching",
            pairs: [
              { id: "a", cardId: "card-a", term: "apple", meaning: "elma" },
              { id: "b", cardId: "card-b", term: "book", meaning: "kitap" },
              { id: "c", cardId: "card-c", term: "chair", meaning: "sandalye" },
              { id: "d", cardId: "card-d", term: "door", meaning: "kapı" },
            ],
            terms: [
              { id: "a", cardId: "card-a", term: "apple", meaning: "elma" },
              { id: "b", cardId: "card-b", term: "book", meaning: "kitap" },
              { id: "c", cardId: "card-c", term: "chair", meaning: "sandalye" },
              { id: "d", cardId: "card-d", term: "door", meaning: "kapı" },
            ],
            meanings: [
              { id: "a", cardId: "card-a", term: "apple", meaning: "elma" },
              { id: "b", cardId: "card-b", term: "book", meaning: "kitap" },
              { id: "c", cardId: "card-c", term: "chair", meaning: "sandalye" },
              { id: "d", cardId: "card-d", term: "door", meaning: "kapı" },
            ],
          }}
          showingAnswer={false}
          answerAccepted={null}
          onSubmit={onSubmit}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    const term = (id: string) => container.querySelector<HTMLButtonElement>(`[data-bonus-term="${id}"]`)!;
    const meaning = (id: string) => container.querySelector<HTMLButtonElement>(`[data-bonus-meaning="${id}"]`)!;

    fireEvent.click(term("a"));
    fireEvent.click(meaning("a"));
    fireEvent.click(term("a"));
    fireEvent.click(meaning("b"));
    fireEvent.click(term("b"));
    fireEvent.click(meaning("a"));
    fireEvent.click(term("c"));
    fireEvent.click(meaning("c"));
    fireEvent.click(term("d"));
    fireEvent.click(meaning("d"));

    fireEvent.click(container.querySelector<HTMLButtonElement>("[data-bonus-check]")!);
    expect(onSubmit).toHaveBeenCalledWith("matching", false);
  });

  it("starts the sentence with its first three tokens already placed", () => {
    const onSubmit = vi.fn();
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={{
            kind: "sentence-order",
            sentence: "I learn every day",
            nativeSentence: "Ben öğreniyorum",
            sourceCardId: "card-a",
            acceptedTokenOrders: [["one", "two", "three", "four"]],
            tokens: [
              { id: "one", text: "I" },
              { id: "two", text: "learn" },
              { id: "three", text: "every" },
              { id: "four", text: "day" },
            ],
          }}
          showingAnswer={false}
          answerAccepted={null}
          onSubmit={onSubmit}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    const token = (id: string) => container.querySelector<HTMLButtonElement>(`[data-bonus-sentence-token="${id}"]`)!;
    expect(document.body.querySelector("[data-bonus-sentence-decoration]")).toBeInTheDocument();
    expect(container.querySelector("[data-bonus-sentence-selected=\"one\"]")).toBeInTheDocument();
    expect(container.querySelector("[data-bonus-sentence-selected=\"two\"]")).toBeInTheDocument();
    expect(container.querySelector("[data-bonus-sentence-selected=\"three\"]")).toBeInTheDocument();
    expect(container.querySelector("[data-bonus-sentence-selected=\"four\"]")).not.toBeInTheDocument();
    const selectedToken = container.querySelector("[data-bonus-sentence-selected=\"three\"]");
    expect(selectedToken).toHaveClass("border-brand", "ring-2");
    fireEvent.click(token("three"));
    expect(container.querySelector("[data-bonus-sentence-selected=\"three\"]")).not.toBeInTheDocument();
    fireEvent.click(token("three"));
    fireEvent.click(token("four"));
    fireEvent.click(container.querySelector<HTMLButtonElement>("[data-bonus-check]")!);
    expect(onSubmit).toHaveBeenCalledWith("sentence-order", true);
  });

  it("animates category words and requires a second tap to select a returned word", () => {
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={{
            kind: "category-sort",
            words: [
              { id: "apple", cardId: "apple", text: "apple" },
              { id: "car", cardId: "car", text: "car" },
              { id: "blue", cardId: "blue", text: "blue" },
            ],
            categories: [
              { id: "fruit", name: "Fruit", wordIds: ["apple"] },
              { id: "transport", name: "Transport", wordIds: ["car"] },
              { id: "color", name: "Color", wordIds: ["blue"] },
            ],
          }}
          showingAnswer={false}
          answerAccepted={null}
          onSubmit={vi.fn()}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    const word = (id: string) => container.querySelector<HTMLButtonElement>(`[data-bonus-category-word="${id}"]`)!;
    const category = (id: string) => container.querySelector<HTMLElement>(`[data-bonus-category="${id}"]`)!;

    fireEvent.click(word("apple"));
    fireEvent.click(category("fruit"));
    expect(word("apple")).toHaveClass("bg-emerald-500", "border-[3px]", "border-b-[6px]");
    expect(container.querySelector("[data-bonus-category-assigned-word=\"apple\"]")).toHaveClass("animate-bonus-category-word-enter");

    fireEvent.click(word("apple"));
    expect(container.querySelector("[data-bonus-category-assigned-word=\"apple\"]")).toHaveClass("animate-bonus-category-word-exit");
    expect(word("apple")).not.toHaveClass("ring-brand");

    fireEvent.click(word("apple"));
    fireEvent.click(category("transport"));
    expect(container.querySelector("[data-bonus-category-assigned-word=\"apple\"]")).toBeInTheDocument();
  });

  it("exposes a skip action alongside bonus question checks", () => {
    const onSkip = vi.fn();
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={{
            kind: "matching",
            pairs: [
              { id: "a", cardId: "card-a", term: "apple", meaning: "elma" },
              { id: "b", cardId: "card-b", term: "book", meaning: "kitap" },
              { id: "c", cardId: "card-c", term: "chair", meaning: "sandalye" },
              { id: "d", cardId: "card-d", term: "door", meaning: "kapÄ±" },
            ],
            terms: [
              { id: "a", cardId: "card-a", term: "apple", meaning: "elma" },
              { id: "b", cardId: "card-b", term: "book", meaning: "kitap" },
              { id: "c", cardId: "card-c", term: "chair", meaning: "sandalye" },
              { id: "d", cardId: "card-d", term: "door", meaning: "kapÄ±" },
            ],
            meanings: [
              { id: "a", cardId: "card-a", term: "apple", meaning: "elma" },
              { id: "b", cardId: "card-b", term: "book", meaning: "kitap" },
              { id: "c", cardId: "card-c", term: "chair", meaning: "sandalye" },
              { id: "d", cardId: "card-d", term: "door", meaning: "kapÄ±" },
            ],
          }}
          showingAnswer={false}
          answerAccepted={null}
          onSubmit={vi.fn()}
          onSkip={onSkip}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    fireEvent.click(container.querySelector<HTMLButtonElement>("[data-quiz-skip]")!);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("marks every matching button as incorrect when skipped", () => {
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <BonusQuestionView
          question={matchingQuestion}
          showingAnswer
          answerAccepted={false}
          wasSkipped
          onSubmit={vi.fn()}
          onSkip={vi.fn()}
          onNext={vi.fn()}
        />
      </LocaleProvider>,
    );

    expect(container.querySelectorAll('[data-bonus-result="incorrect"]')).toHaveLength(8);
    expect(container.querySelectorAll(".animate-bonus-incorrect-shake")).toHaveLength(8);
  });
});
