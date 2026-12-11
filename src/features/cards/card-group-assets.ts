import { CARD_GROUPS, getCardGroupForCard, type CardGroupIcon } from "./card-group-definitions";
import type { CardExample, LanguageCode, VocabularyCard } from "@/types/domain";

export type CardGroupAssetCard = Pick<
  VocabularyCard,
  | "id"
  | "sourceKey"
  | "englishKey"
  | "language"
  | "tier"
  | "termKind"
  | "term"
  | "translation"
  | "translations"
  | "translationMeaningsByLocale"
  | "pronunciation"
  | "partOfSpeech"
  | "example"
  | "exampleTranslation"
  | "examples"
>;

export interface CardGroupCatalogAsset {
  version: 1;
  language: LanguageCode;
  groups: Record<CardGroupIcon, CardGroupAssetCard[]>;
}

export const CARD_GROUP_CATALOG_VERSION = 1 as const;

function toAssetCard(card: VocabularyCard): CardGroupAssetCard {
  return {
    id: card.id,
    sourceKey: card.sourceKey,
    englishKey: card.englishKey,
    language: card.language,
    tier: card.tier,
    termKind: card.termKind,
    term: card.term,
    translation: card.translation,
    translations: card.translations,
    translationMeaningsByLocale: card.translationMeaningsByLocale,
    pronunciation: card.pronunciation,
    partOfSpeech: card.partOfSpeech,
    example: card.example,
    exampleTranslation: card.exampleTranslation,
    examples: card.examples,
  };
}

export function createCardGroupCatalogAsset(
  language: LanguageCode,
  cards: readonly VocabularyCard[],
): CardGroupCatalogAsset {
  const groups = Object.fromEntries(
    CARD_GROUPS.map(({ id }) => [id, [] as CardGroupAssetCard[]]),
  ) as Record<CardGroupIcon, CardGroupAssetCard[]>;

  for (const card of cards) {
    if (card.language !== language) continue;
    const group = getCardGroupForCard(card);
    if (!group) continue;
    groups[group.id].push(toAssetCard(card));
  }

  return { version: CARD_GROUP_CATALOG_VERSION, language, groups };
}

export function hydrateCardGroupAssetCard(assetCard: CardGroupAssetCard): VocabularyCard {
  const examples = assetCard.examples.map((example: CardExample) => ({ ...example }));
  const emptyGrammar = { summary: "", rules: [], details: [] };

  return {
    ...assetCard,
    examples,
    grammar: emptyGrammar,
    grammarByLocale: {} as VocabularyCard["grammarByLocale"],
  };
}
