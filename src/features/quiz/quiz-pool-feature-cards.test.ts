import { describe, expect, it } from "vitest";
import type { InventoryCard, VocabularyCard } from "@/types/domain";
import {
  DECK_ADDITION_CARD_COUNT,
  EASY_LEARNING_CATALOG_CANDIDATE_LIMIT,
  selectDeckAdditionCards,
  selectEasyLearningCatalogCandidates,
} from "@/features/quiz/quiz-pool-feature-cards";

function makeCard(id: string, tier: VocabularyCard["tier"] = "A1"): VocabularyCard {
  return {
    id,
    sourceKey: id,
    englishKey: id,
    language: "en",
    tier,
    termKind: "word",
    term: `term-${id}`,
    translation: `meaning-${id}`,
    translations: { en: `meaning-${id}` } as VocabularyCard["translations"],
    translationMeaningsByLocale: { en: [`meaning-${id}`] } as VocabularyCard["translationMeaningsByLocale"],
    pronunciation: id,
    partOfSpeech: "noun",
    example: "",
    exampleTranslation: "",
    examples: [],
    grammar: { summary: "", rules: [], details: [] },
    grammarByLocale: {} as VocabularyCard["grammarByLocale"],
  };
}

function own(card: VocabularyCard): InventoryCard {
  return {
    cardId: card.sourceKey,
    status: "active",
    correctCount: 0,
    addedAt: "test",
  } as InventoryCard;
}

describe("quiz feature catalog card selection", () => {
  it("keeps deck-addition suggestions weighted toward owned tiers and excludes owned cards", () => {
    const ownedA2 = makeCard("owned-a2", "A2");
    const candidates = [
      ownedA2,
      ...Array.from({ length: 12 }, (_, index) => makeCard(`a1-${index}`, "A1")),
      ...Array.from({ length: 12 }, (_, index) => makeCard(`a2-${index}`, "A2")),
      ...Array.from({ length: 12 }, (_, index) => makeCard(`b1-${index}`, "B1")),
    ];

    const selected = selectDeckAdditionCards([own(ownedA2)], "en", candidates, [], () => 0);

    expect(selected).toHaveLength(DECK_ADDITION_CARD_COUNT);
    expect(selected.every((card) => card.tier === "A2")).toBe(true);
    expect(selected).not.toContain(ownedA2);
    expect(new Set(selected.map((card) => card.id)).size).toBe(selected.length);
  });

  it("lets a custom card replace a catalog entry with the same source key", () => {
    const bundledCard = makeCard("same-key", "A1");
    const customCard = { ...makeCard("custom-id", "A2"), sourceKey: bundledCard.sourceKey };
    const selected = selectDeckAdditionCards([], "en", [bundledCard], [customCard], () => 0);

    expect(selected).toEqual([customCard]);
  });

  it("builds a bounded unowned easy-learning reserve from the requested language only", () => {
    const ownedCard = makeCard("owned");
    const catalog: VocabularyCard[] = [
      ownedCard,
      ...Array.from({ length: EASY_LEARNING_CATALOG_CANDIDATE_LIMIT + 50 }, (_, index) => makeCard(`available-${index}`)),
      { ...makeCard("german", "A1"), language: "de" },
    ];

    const selected = selectEasyLearningCatalogCandidates([own(ownedCard)], "en", catalog, () => 0);

    expect(selected).toHaveLength(EASY_LEARNING_CATALOG_CANDIDATE_LIMIT);
    expect(selected.some((card) => card.id === ownedCard.id)).toBe(false);
    expect(selected.every((card) => card.language === "en")).toBe(true);
    expect(new Set(selected.map((card) => card.id)).size).toBe(selected.length);
  });
});
