import { describe, expect, it } from "vitest";
import { VOCABULARY_CARDS } from "@/data/cards";
import { buildQuizPool as buildQuizPoolUsingCatalog, type QuizPoolPerformanceDiagnostics, type QuizPoolInput } from "@/features/quiz/quiz-pool-engine";
import { buildPreparedQuizDeck } from "@/features/quiz/quiz-pool-deck";
import type { QuizPoolProgressUpdate } from "@/features/quiz/quiz-pool-types";

function buildQuizPool(
  input: QuizPoolInput,
  shouldCancel: () => boolean = () => false,
  onProgress?: (update: QuizPoolProgressUpdate) => void,
  onDiagnostics?: Parameters<typeof buildQuizPoolUsingCatalog>[4],
  catalogCards: typeof VOCABULARY_CARDS = VOCABULARY_CARDS,
  onPerformanceDiagnostics?: (diagnostics: QuizPoolPerformanceDiagnostics) => void,
) {
  return buildQuizPoolUsingCatalog(
    input,
    catalogCards,
    shouldCancel,
    onProgress,
    onDiagnostics,
    onPerformanceDiagnostics,
  );
}

describe("buildQuizPool", () => {
  it("prepares a serializable question pool from the supplied inventory snapshot", async () => {
    const card = VOCABULARY_CARDS[0];
    const pool = await buildQuizPool({
      key: "test-pool",
      seed: "test-seed",
      cards: [{ cardId: card.id, status: "active", correctCount: 0, addedAt: "2026-01-01T00:00:00.000Z" }],
      customCards: [],
      language: card.language,
      mode: "active",
      locale: "en",
      normalQuestionType: "text",
      bonusAfterEachNormalQuestion: false,
    });

    expect(pool.key).toBe("test-pool");
    expect(pool).toMatchObject({ totalCandidateCount: 1, metadataReady: true, complete: true });
    expect(pool.regularItems).toHaveLength(1);
    expect(pool.regularItems[0]).toMatchObject({
      card: { id: card.id },
      inventoryCard: { cardId: card.id },
      questionType: "text",
    });
    expect(pool.bonusPlans).toHaveLength(1);
    expect(() => JSON.stringify(pool)).not.toThrow();
  });

  it("publishes the quick-start question batch before preparing result and easy-learning catalog candidates", async () => {
    const cards = VOCABULARY_CARDS
      .filter((card) => card.language === "en" && card.tier === "A1")
      .slice(0, 3);
    const progress: QuizPoolProgressUpdate[] = [];

    const pool = await buildQuizPool({
      key: "feature-candidates-after-quick-start",
      seed: "feature-candidates-after-quick-start",
      cards: cards.map((card) => ({
        cardId: card.id,
        status: "active" as const,
        correctCount: 0,
        addedAt: "2026-01-01T00:00:00.000Z",
      })),
      customCards: [],
      language: "en",
      mode: "active",
      locale: "tr",
      normalQuestionType: "text",
      bonusAfterEachNormalQuestion: false,
    }, undefined, (update) => progress.push(update));

    const quickStartUpdate = progress.find((update) => update.regularItems.length >= 2);
    const featureMetadataUpdate = [...progress].reverse().find((update) =>
      update.metadata?.deckAdditionCards.length && update.metadata.easyLearningCatalogCandidates.length,
    );

    expect(quickStartUpdate).toBeDefined();
    expect(quickStartUpdate?.metadata).toBeUndefined();
    expect(featureMetadataUpdate?.metadata?.deckAdditionCards).toHaveLength(10);
    expect(featureMetadataUpdate?.metadata?.easyLearningCatalogCandidates.length).toBeGreaterThan(0);
    expect(pool.deckAdditionCards).toHaveLength(10);
    expect(pool.easyLearningCatalogCandidates.length).toBeGreaterThan(0);
  });

  it("reports candidate diagnostics from the same catalog and filters used by quiz preparation", async () => {
    const card = VOCABULARY_CARDS.find((item) => item.language === "de")!;
    let diagnostics: Parameters<NonNullable<Parameters<typeof buildQuizPool>[3]>>[0] | undefined;

    const pool = await buildQuizPool({
      key: "candidate-diagnostics",
      seed: "candidate-diagnostics",
      cards: [{ cardId: card.id, status: "active", correctCount: 0, addedAt: "2026-01-01T00:00:00.000Z" }],
      customCards: [],
      language: "de",
      mode: "active",
      locale: "en",
      normalQuestionType: "text",
      bonusAfterEachNormalQuestion: false,
    }, undefined, undefined, (value) => {
      diagnostics = value;
    });

    expect(diagnostics).toMatchObject({
      inventoryCount: 1,
      catalogCardCount: VOCABULARY_CARDS.length,
      joinedCatalogMatches: 1,
      targetLanguageMatches: 1,
      modeStatusMatches: 1,
      afterReviewFilterCount: 1,
      eligibleSourceCount: 1,
      candidateInventoryMatches: 1,
      inputLanguage: "de",
      mode: "active",
    });
    expect(pool.regularItems).toHaveLength(1);
  });

  it("uses the explicitly supplied worker catalog instead of another module catalog instance", async () => {
    const sourceCard = VOCABULARY_CARDS.find((item) => item.language === "de")!;
    const workerCard = {
      ...sourceCard,
      id: "de:A1:word:worker-catalog-test:noun",
      sourceKey: "de:A1:word:worker-catalog-test:noun",
      term: "Worker-Katalogtest",
    };
    let diagnostics: Parameters<NonNullable<Parameters<typeof buildQuizPool>[3]>>[0] | undefined;

    const pool = await buildQuizPool({
      key: "explicit-worker-catalog",
      seed: "explicit-worker-catalog",
      cards: [{ cardId: workerCard.sourceKey, status: "active", correctCount: 0, addedAt: "2026-01-01T00:00:00.000Z" }],
      customCards: [],
      language: "de",
      mode: "active",
      locale: "en",
      normalQuestionType: "text",
      bonusAfterEachNormalQuestion: false,
    }, undefined, undefined, (value) => {
      diagnostics = value;
    }, [workerCard]);

    expect(diagnostics).toMatchObject({
      catalogCardCount: 1,
      joinedCatalogMatches: 1,
      targetLanguageMatches: 1,
      modeStatusMatches: 1,
      candidateInventoryMatches: 1,
    });
    expect(pool.regularItems[0]?.card).toMatchObject({
      id: workerCard.id,
      term: "Worker-Katalogtest",
    });
  });

  it("reports opt-in pool-stage timings without changing the prepared question", async () => {
    const card = VOCABULARY_CARDS.find((item) => item.language === "de")!;
    let performanceDiagnostics: QuizPoolPerformanceDiagnostics | undefined;
    const pool = await buildQuizPool({
      key: "pool-performance-diagnostics",
      seed: "pool-performance-diagnostics",
      cards: [{ cardId: card.id, status: "active", correctCount: 0, addedAt: "2026-01-01T00:00:00.000Z" }],
      customCards: [],
      language: "de",
      mode: "active",
      locale: "en",
      normalQuestionType: "text",
      bonusAfterEachNormalQuestion: false,
    }, undefined, undefined, undefined, [card], (diagnostics) => {
      performanceDiagnostics = diagnostics;
    });

    expect(performanceDiagnostics).toMatchObject({
      firstQuestionType: "text",
      candidateCount: 1,
      builtQuestionCount: 1,
    });
    expect(performanceDiagnostics?.firstQuestionBuildMs).not.toBeNull();
    expect(performanceDiagnostics?.poolTotalMs).toBeGreaterThanOrEqual(
      performanceDiagnostics?.firstQuestionBuildMs ?? Number.POSITIVE_INFINITY,
    );
    expect(performanceDiagnostics?.candidateSelectionMs).toBeGreaterThanOrEqual(0);
    expect(performanceDiagnostics?.questionConstructionMs).toBeGreaterThanOrEqual(0);
    expect(performanceDiagnostics?.bonusConstructionMs).toBeGreaterThanOrEqual(0);
    expect(performanceDiagnostics?.progressDispatchMs).toBeGreaterThanOrEqual(0);
    expect(performanceDiagnostics?.eventLoopYieldMs).toBeGreaterThanOrEqual(0);
    expect(pool.regularItems).toHaveLength(1);
    expect(pool.regularItems[0]).toMatchObject({ card: { id: card.id }, questionType: "text" });
  });

  it("does not force a first active card to become learned for a new learner", async () => {
    const card = VOCABULARY_CARDS.find((item) => item.tier === "A1")!;
    const pool = await buildQuizPool({
      key: "new-learner-pool",
      seed: "new-learner-seed",
      cards: [{ cardId: card.id, status: "active", correctCount: 0, addedAt: "2026-01-01T00:00:00.000Z" }],
      customCards: [],
      language: card.language,
      mode: "active",
      locale: "en",
      normalQuestionType: null,
      bonusAfterEachNormalQuestion: false,
    });

    expect(pool.regularItems).toHaveLength(1);
    expect(pool.regularItems[0]?.willLearn).toBe(false);
    expect(pool.regularItems[0]).not.toHaveProperty("forceLearned");
  });

  it("prioritizes the most recently studied active cards when building the quiz deck", async () => {
    const cards = VOCABULARY_CARDS.filter((item) => item.language === "en").slice(0, 3);
    const pool = await buildQuizPool({
      key: "recent-study-priority",
      seed: "recent-study-priority",
      cards: cards.map((card) => ({
        cardId: card.id,
        status: "active" as const,
        correctCount: 0,
        addedAt: "2026-01-01T00:00:00.000Z",
      })),
      studyByCardId: {
        [cards[0]!.id]: { lastStudiedAt: "2026-11-25T10:00:00.000Z", familiarityLevel: 0, nextReviewAt: null },
        [cards[1]!.id]: { lastStudiedAt: "2026-11-20T10:00:00.000Z", familiarityLevel: 0, nextReviewAt: null },
      },
      reviewNow: Date.parse("2026-11-25T12:00:00.000Z"),
      customCards: [],
      language: "en",
      mode: "active",
      locale: "tr",
      normalQuestionType: "text",
      bonusAfterEachNormalQuestion: false,
    });

    expect(pool.regularItems.map((item) => item.card.id)).toEqual([
      cards[0]!.id,
      cards[1]!.id,
      cards[2]!.id,
    ]);
  });

  it("selects zero-progress active cards before progressed cards even when they were studied less recently", async () => {
    const cards = VOCABULARY_CARDS
      .filter((item) => item.language === "en" && item.tier === "C1")
      .slice(0, 4);
    expect(cards).toHaveLength(4);

    const zeroProgressCards = cards.slice(0, 2);
    const progressedCards = cards.slice(2);
    const pool = await buildQuizPool({
      key: "zero-progress-priority",
      seed: "zero-progress-priority",
      cards: cards.map((card, index) => ({
        cardId: card.id,
        status: "active" as const,
        correctCount: index < 2 ? 0 : 1,
        addedAt: "2026-01-01T00:00:00.000Z",
      })),
      studyByCardId: {
        [zeroProgressCards[0]!.id]: { lastStudiedAt: "2026-11-20T10:00:00.000Z", familiarityLevel: 0, nextReviewAt: null },
        [zeroProgressCards[1]!.id]: { lastStudiedAt: "2026-11-20T11:00:00.000Z", familiarityLevel: 0, nextReviewAt: null },
        [progressedCards[0]!.id]: { lastStudiedAt: "2026-11-25T10:00:00.000Z", familiarityLevel: 0, nextReviewAt: null },
        [progressedCards[1]!.id]: { lastStudiedAt: "2026-11-25T11:00:00.000Z", familiarityLevel: 0, nextReviewAt: null },
      },
      customCards: [],
      language: "en",
      mode: "active",
      locale: "en",
      normalQuestionType: "text",
      bonusAfterEachNormalQuestion: false,
    });
    const selectedCards = buildPreparedQuizDeck(pool, {
      targetRegularCount: 2,
      sessionId: "zero-progress-priority-session",
      hasFixedQuestionType: true,
      bonusAfterEachNormalQuestion: false,
      includeBonusQuestions: false,
    }).items.map((item) => item.card.id);

    expect(new Set(selectedCards)).toEqual(new Set(zeroProgressCards.map((card) => card.id)));
  });

  it("includes only learned cards whose local review time is due", async () => {
    const cards = VOCABULARY_CARDS.filter((item) => item.language === "en").slice(0, 2);
    const reviewNow = Date.parse("2026-11-25T12:00:00.000Z");
    const pool = await buildQuizPool({
      key: "learned-due-only",
      seed: "learned-due-only",
      cards: cards.map((card) => ({
        cardId: card.id,
        status: "learned" as const,
        correctCount: 2,
        addedAt: "2026-01-01T00:00:00.000Z",
      })),
      studyByCardId: {
        [cards[0]!.id]: { lastStudiedAt: "2026-11-25T10:00:00.000Z", familiarityLevel: 2, nextReviewAt: "2026-11-25T11:00:00.000Z" },
        [cards[1]!.id]: { lastStudiedAt: "2026-11-25T11:30:00.000Z", familiarityLevel: 4, nextReviewAt: "2026-11-26T00:00:00.000Z" },
      },
      reviewNow,
      customCards: [],
      language: "en",
      mode: "learned",
      locale: "tr",
      normalQuestionType: "text",
      bonusAfterEachNormalQuestion: false,
    });

    expect(pool.totalCandidateCount).toBe(1);
    expect(pool.regularItems.map((item) => item.card.id)).toEqual([cards[0]!.id]);
  });

  it("stops when the preparation has been cancelled", async () => {
    await expect(buildQuizPool({
      key: "cancelled-pool",
      seed: "cancelled-seed",
      cards: [],
      customCards: [],
      language: "en",
      mode: "active",
      locale: "en",
      normalQuestionType: null,
      bonusAfterEachNormalQuestion: false,
    }, () => true)).rejects.toMatchObject({ name: "AbortError" });
  });

  it("emits prepared question batches before the full pool completes", async () => {
    const cards = VOCABULARY_CARDS.filter((card) => card.language === "en").slice(0, 6);
    const updates: QuizPoolProgressUpdate[] = [];

    const pool = await buildQuizPool({
      key: "progressive-pool",
      seed: "progressive-seed",
      cards: cards.map((card) => ({
        cardId: card.id,
        status: "active",
        correctCount: 0,
        addedAt: "2026-01-01T00:00:00.000Z",
      })),
      customCards: [],
      language: "en",
      mode: "active",
      locale: "en",
      normalQuestionType: "text",
      bonusAfterEachNormalQuestion: false,
    }, undefined, (update) => updates.push(update));

    const questionUpdates = updates.filter((update) => update.regularItems.length > 0);
    expect(updates[0]).toMatchObject({
      totalCandidateCount: cards.length,
      regularItems: [],
      metadata: expect.any(Object),
    });
    expect(questionUpdates.length).toBeGreaterThan(1);
    expect(questionUpdates.every((update) => update.regularItems.length <= 2)).toBe(true);
    expect(questionUpdates.flatMap((update) => update.regularItems)).toEqual(pool.regularItems);
    expect(questionUpdates.flatMap((update) => update.bonusPlans)).toEqual(pool.bonusPlans);
  });
});
