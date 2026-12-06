import { describe, expect, it } from "vitest";
import { getQuizPoolKey, type QuizPoolRequest } from "@/features/quiz/quiz-pool-preparation";

const baseRequest: QuizPoolRequest = {
  ownerScope: "synthetic-user",
  cards: [{ cardId: "de:A1:word:denken:verb", status: "active", correctCount: 0, addedAt: "2026-12-06T00:00:00.000Z" }],
  customCards: [],
  language: "de",
  mode: "active",
  locale: "en",
  normalQuestionType: null,
  bonusAfterEachNormalQuestion: false,
};

describe("getQuizPoolKey", () => {
  it("reuses active quiz preparation when only the unused review timestamp changes", () => {
    expect(getQuizPoolKey({ ...baseRequest, reviewNow: 1_797_000_000_000 }))
      .toBe(getQuizPoolKey({ ...baseRequest, reviewNow: 1_797_000_500_000 }));
  });

  it("keeps learned-review preparation scoped to the review timestamp", () => {
    const learnedRequest = { ...baseRequest, mode: "learned" as const };
    expect(getQuizPoolKey({ ...learnedRequest, reviewNow: 1_797_000_000_000 }))
      .not.toBe(getQuizPoolKey({ ...learnedRequest, reviewNow: 1_797_000_500_000 }));
  });
});
