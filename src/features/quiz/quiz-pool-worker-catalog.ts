import type { CardDefinitionMap } from "@/data/card-definitions";
import type { LanguageCode, LocaleCode, VocabularyCard } from "@/types/domain";

export type QuizWorkerCoreRow = [
  id: string,
  sourceKey: string,
  englishKey: string,
  language: LanguageCode,
  tier: VocabularyCard["tier"],
  termKind: VocabularyCard["termKind"],
  term: string,
  partOfSpeech: string,
  pronunciation: string,
];

export type QuizWorkerExampleRow = [exampleId: string, sentence: string, translation: string];
export type QuizWorkerExampleCardRow = [cardIndex: number, examples: QuizWorkerExampleRow[]];

export interface QuizWorkerDefinitionPayload {
  shared: Record<string, string>;
  cardOverrides: Array<[cardIndex: number, definition: string]>;
}

export interface QuizWorkerCatalogAssets {
  core: QuizWorkerCoreRow[];
  translations: Partial<Record<LocaleCode, string[]>>;
  definitions: Partial<Record<LocaleCode, QuizWorkerDefinitionPayload>>;
  examples: Partial<Record<LanguageCode, QuizWorkerExampleCardRow[]>>;
}

export interface QuizWorkerCatalogManifest {
  version: 2;
  cardCount: number;
  assets: {
    core: string;
    translations: Partial<Record<LocaleCode, string>>;
    definitions: Partial<Record<LocaleCode, string>>;
    examples: Partial<Record<LanguageCode, string>>;
  };
}

export function createQuizWorkerCatalogAssets(
  cards: VocabularyCard[],
  definitions: CardDefinitionMap,
  localeCodes: readonly LocaleCode[],
  languageCodes: readonly LanguageCode[],
): QuizWorkerCatalogAssets {
  const core: QuizWorkerCoreRow[] = [];
  const examples = new Map<LanguageCode, QuizWorkerExampleCardRow[]>();
  const cardOverridesByLocale = new Map<LocaleCode, Array<[number, string]>>(
    localeCodes.map((locale) => [locale, []]),
  );

  cards.forEach((card, cardIndex) => {
    core.push([
      card.id,
      card.sourceKey,
      card.englishKey,
      card.language,
      card.tier,
      card.termKind,
      card.term,
      card.partOfSpeech,
      card.pronunciation,
    ]);

    const languageExamples = examples.get(card.language) ?? [];
    if (card.examples.length > 0) {
      languageExamples.push([
        cardIndex,
        card.examples.map((example) => [example.id, example.sentence, example.translation]),
      ]);
    }
    examples.set(card.language, languageExamples);

    for (const locale of localeCodes) {
      const override = card.definitionsByLocale?.[locale]?.trim();
      if (override) cardOverridesByLocale.get(locale)?.push([cardIndex, override]);
    }
  });

  const translations = Object.fromEntries(localeCodes.map((locale) => [
    locale,
    cards.map((card) => {
      const meanings = card.translationMeaningsByLocale[locale];
      return meanings?.[0]?.trim() || card.translations[locale]?.trim() || card.translation.trim();
    }),
  ])) as Partial<Record<LocaleCode, string[]>>;

  const definitionPacks = Object.fromEntries(localeCodes.map((locale) => [
    locale,
    {
      shared: Object.fromEntries(
        Object.entries(definitions)
          .map(([key, values]) => [key, values[locale]?.trim() ?? ""] as const)
          .filter((entry): entry is readonly [string, string] => Boolean(entry[1])),
      ),
      cardOverrides: cardOverridesByLocale.get(locale) ?? [],
    },
  ])) as Partial<Record<LocaleCode, QuizWorkerDefinitionPayload>>;

  return {
    core,
    translations,
    definitions: definitionPacks,
    examples: Object.fromEntries(languageCodes.map((language) => [language, examples.get(language) ?? []])),
  };
}

export const VOCABULARY_CARDS: VocabularyCard[] = [];
export const CARD_DEFINITIONS: CardDefinitionMap = {};

let catalogInitialized = false;

export function createQuizPoolWorkerCards(rows: QuizWorkerCoreRow[]): VocabularyCard[] {
  return rows.map(([id, sourceKey, englishKey, language, tier, termKind, term, partOfSpeech, pronunciation]) => ({
    id,
    sourceKey,
    englishKey,
    language,
    tier,
    termKind,
    term,
    translation: "",
    translations: {} as VocabularyCard["translations"],
    translationMeaningsByLocale: {} as VocabularyCard["translationMeaningsByLocale"],
    pronunciation,
    partOfSpeech,
    example: "",
    exampleTranslation: "",
    examples: [],
    grammar: { summary: "", rules: [], details: [] },
    grammarByLocale: {} as VocabularyCard["grammarByLocale"],
  }));
}

export function initializeQuizPoolWorkerCatalog(cards: VocabularyCard[], definitions: CardDefinitionMap) {
  if (catalogInitialized) return;
  VOCABULARY_CARDS.push(...cards);
  Object.assign(CARD_DEFINITIONS, definitions);
  catalogInitialized = true;
}

export function initializeQuizPoolWorkerCatalogCore(rows: QuizWorkerCoreRow[]) {
  initializeQuizPoolWorkerCatalog(createQuizPoolWorkerCards(rows), {});
}

export function applyQuizPoolWorkerTranslations(locale: LocaleCode, values: string[]) {
  if (values.length !== VOCABULARY_CARDS.length) {
    throw new Error(`Quiz translation pack ${locale} has ${values.length} rows; expected ${VOCABULARY_CARDS.length}.`);
  }

  VOCABULARY_CARDS.forEach((card, index) => {
    const meaning = values[index] ?? "";
    card.translations[locale] = meaning;
    card.translationMeaningsByLocale[locale] = meaning ? [meaning] : [];
  });
}

export function applyQuizPoolWorkerDefinitions(
  locale: LocaleCode,
  payload: QuizWorkerDefinitionPayload,
) {
  for (const [key, definition] of Object.entries(payload.shared)) {
    const values = CARD_DEFINITIONS[key] ?? {};
    values[locale] = definition;
    CARD_DEFINITIONS[key] = values;
  }

  for (const [cardIndex, definition] of payload.cardOverrides) {
    const card = VOCABULARY_CARDS[cardIndex];
    if (!card) continue;
    card.definitionsByLocale = { ...card.definitionsByLocale, [locale]: definition };
  }
}

export function applyQuizPoolWorkerExamples(
  language: LanguageCode,
  rows: QuizWorkerExampleCardRow[],
) {
  for (const [cardIndex, exampleRows] of rows) {
    const card = VOCABULARY_CARDS[cardIndex];
    if (!card) continue;
    card.examples = exampleRows.map(([id, sentence, translation]) => ({
      id,
      context: "daily",
      label: "",
      sentence,
      translation,
      translations: {} as VocabularyCard["examples"][number]["translations"],
    }));
    card.example = card.examples[0]?.sentence ?? "";
    card.exampleTranslation = card.examples[0]?.translation ?? "";
  }

  // The selected language is explicit in the manifest; keeping this guard catches
  // malformed assets without requiring a second full traversal of the catalog.
  if (!rows.every(([cardIndex]) => VOCABULARY_CARDS[cardIndex]?.language === language)) {
    throw new Error(`Quiz example pack ${language} contains a card from another language.`);
  }
}

export function isQuizPoolWorkerCatalogInitialized() {
  return catalogInitialized;
}
