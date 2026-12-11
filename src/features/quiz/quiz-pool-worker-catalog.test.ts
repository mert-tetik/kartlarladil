import { describe, expect, it } from "vitest";
import { LANGUAGE_CODES, LOCALE_CODES } from "@/data/languages";
import { VOCABULARY_CARDS as SOURCE_VOCABULARY_CARDS } from "@/data/cards";
import { getPrimaryCardTranslation, getStudyLocale } from "@/features/cards/card-localization";
import { getCardDefinitionKey, type CardDefinitionMap } from "@/data/card-definitions";
import { CARD_DEFINITIONS as SOURCE_CARD_DEFINITIONS } from "@/data/card-definitions.generated";
import type { VocabularyCard } from "@/types/domain";
import {
  CARD_DEFINITIONS,
  applyQuizPoolWorkerDefinitions,
  applyQuizPoolWorkerExamples,
  applyQuizPoolWorkerTranslations,
  createQuizPoolWorkerCards,
  createQuizWorkerCatalogAssets,
  initializeQuizPoolWorkerCatalogCore,
  initializeQuizPoolWorkerCatalog,
  isQuizPoolWorkerCatalogInitialized,
  VOCABULARY_CARDS as WORKER_CATALOG_CARDS,
} from "@/features/quiz/quiz-pool-worker-catalog";
import { hydrateQuizWorkerCards } from "@/features/quiz/quiz-pool-worker-card-hydration";

describe("quiz pool worker catalog injection", () => {
  it("hydrates the worker-only catalog and definitions once without replacing exported references", () => {
    const rows = [["en:A1:word:hello", "en:A1:word:hello", "hello", "en", "A1", "word", "hello", "noun", "həˈloʊ"]] as const;
    const cards = createQuizPoolWorkerCards(rows as never);
    const definitions = {
      "en:A1:word:hello": { tr: "merhaba" },
    } as CardDefinitionMap;
    const exportedCards = WORKER_CATALOG_CARDS;
    const exportedDefinitions = CARD_DEFINITIONS;

    expect(isQuizPoolWorkerCatalogInitialized()).toBe(false);
    initializeQuizPoolWorkerCatalog(cards, definitions);

    expect(isQuizPoolWorkerCatalogInitialized()).toBe(true);
    expect(WORKER_CATALOG_CARDS).toBe(exportedCards);
    expect(CARD_DEFINITIONS).toBe(exportedDefinitions);
    expect(WORKER_CATALOG_CARDS).toEqual(cards);
    expect(CARD_DEFINITIONS).toMatchObject(definitions);
    expect(() => initializeQuizPoolWorkerCatalog([], {})).not.toThrow();
    expect(WORKER_CATALOG_CARDS).toHaveLength(1);

    initializeQuizPoolWorkerCatalogCore(rows as never);
    applyQuizPoolWorkerTranslations("tr", ["merhaba"]);
    applyQuizPoolWorkerDefinitions("tr", { shared: {}, cardOverrides: [] });
    applyQuizPoolWorkerExamples("en", [[0, [["daily", "Hello there.", ""]]]]);
    expect(WORKER_CATALOG_CARDS[0]?.translationMeaningsByLocale.tr).toEqual(["merhaba"]);
    expect(WORKER_CATALOG_CARDS[0]?.examples[0]?.sentence).toBe("Hello there.");
  });
});

describe("split quiz worker catalog assets", () => {
  it("preserves normalized quiz meanings for every UI locale and emits compact core rows", () => {
    const sourceCard = SOURCE_VOCABULARY_CARDS.find((card) =>
      card.examples.length > 0 && SOURCE_CARD_DEFINITIONS[getCardDefinitionKey(card)]?.tr,
    );
    expect(sourceCard).toBeDefined();
    if (!sourceCard) return;

    const assets = createQuizWorkerCatalogAssets([sourceCard], {}, LOCALE_CODES, LANGUAGE_CODES);
    expect(assets.core[0]).toEqual([
      sourceCard.id,
      sourceCard.sourceKey,
      sourceCard.englishKey,
      sourceCard.language,
      sourceCard.tier,
      sourceCard.termKind,
      sourceCard.term,
      sourceCard.partOfSpeech,
      sourceCard.pronunciation,
    ]);
    for (const uiLocale of LOCALE_CODES) {
      const studyLocale = getStudyLocale(sourceCard.language, uiLocale);
      expect(assets.translations[studyLocale]?.[0]).toBe(getPrimaryCardTranslation(sourceCard, uiLocale));
    }
    expect(assets.core[0]).toHaveLength(9);
  });

  it("keeps definition locales, per-card overrides, and indexed examples in separate packs", () => {
    const sourceCard = SOURCE_VOCABULARY_CARDS.find((card) =>
      card.examples.length > 0 && SOURCE_CARD_DEFINITIONS[getCardDefinitionKey(card)]?.tr,
    );
    expect(sourceCard).toBeDefined();
    if (!sourceCard) return;

    const definitionKey = getCardDefinitionKey(sourceCard);
    const definitions = SOURCE_CARD_DEFINITIONS as CardDefinitionMap;
    const assets = createQuizWorkerCatalogAssets(
      [sourceCard],
      definitions,
      LOCALE_CODES,
      LANGUAGE_CODES,
    );
    const examples = assets.examples[sourceCard.language]?.find(([cardIndex]) => cardIndex === 0)?.[1];

    expect(assets.definitions.tr?.shared[definitionKey]).toBe(definitions[definitionKey]?.tr);
    expect(examples).toEqual(sourceCard.examples.map((example) => [example.id, example.sentence, example.translation]));
    expect(assets.examples[sourceCard.language]?.every(([cardIndex]) => cardIndex === 0)).toBe(true);
  });

  it("can reconstruct the quiz-only card objects without display-only catalog data", () => {
    const sourceCard = SOURCE_VOCABULARY_CARDS[0]!;
    const assets = createQuizWorkerCatalogAssets([sourceCard], {}, LOCALE_CODES, LANGUAGE_CODES);
    const card = createQuizPoolWorkerCards(assets.core)[0]!;

    expect(card).toMatchObject({
      id: sourceCard.id,
      sourceKey: sourceCard.sourceKey,
      englishKey: sourceCard.englishKey,
      language: sourceCard.language,
      term: sourceCard.term,
    });
    expect(card).not.toHaveProperty("grammarByLocale", sourceCard.grammarByLocale);
    expect(card.pronunciation).toBe(sourceCard.pronunciation);
  });
});

describe("quiz worker card hydration", () => {
  it("restores authoritative cards at nested question and bonus metadata locations", () => {
    const fullCard = SOURCE_VOCABULARY_CARDS[0]!;
    const compactCard = {
      id: fullCard.id,
      sourceKey: fullCard.sourceKey,
      language: fullCard.language,
      term: fullCard.term,
    };
    const result = hydrateQuizWorkerCards({
      regularItems: [{ card: compactCard, question: { card: compactCard } }],
      metadata: { bonusCards: [compactCard] },
    }, (cardId) => cardId === fullCard.id ? fullCard : undefined);

    expect(result.regularItems[0]?.card).toBe(fullCard);
    expect(result.regularItems[0]?.question.card).toBe(fullCard);
    expect(result.metadata.bonusCards[0]).toBe(fullCard);
  });
});
