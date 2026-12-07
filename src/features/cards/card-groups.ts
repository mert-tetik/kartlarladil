import { VOCABULARY_CARDS } from "@/data/cards";
import type { LanguageCode, VocabularyCard } from "@/types/domain";
import { getCardGroupForCard, type CardGroupIcon } from "./card-group-definitions";

export * from "./card-group-definitions";

const cardsByCatalogAndLanguage = new WeakMap<
  readonly VocabularyCard[],
  Map<LanguageCode, Map<CardGroupIcon, VocabularyCard[]>>
>();

function getCardsByGroupForLanguage(
  language: LanguageCode,
  catalogCards: readonly VocabularyCard[],
): Map<CardGroupIcon, VocabularyCard[]> {
  let languageIndexes = cardsByCatalogAndLanguage.get(catalogCards);
  if (!languageIndexes) {
    languageIndexes = new Map();
    cardsByCatalogAndLanguage.set(catalogCards, languageIndexes);
  }

  const cachedIndex = languageIndexes.get(language);
  if (cachedIndex) return cachedIndex;

  const cardsByGroup = new Map<CardGroupIcon, VocabularyCard[]>();
  for (const card of catalogCards) {
    if (card.language !== language) continue;

    const groupId = getCardGroupForCard(card)?.id;
    if (!groupId) continue;

    const groupCards = cardsByGroup.get(groupId);
    if (groupCards) groupCards.push(card);
    else cardsByGroup.set(groupId, [card]);
  }

  languageIndexes.set(language, cardsByGroup);
  return cardsByGroup;
}

export function getCardsForGroup(
  groupId: CardGroupIcon,
  language: LanguageCode,
  catalogCards: readonly VocabularyCard[] = VOCABULARY_CARDS,
): VocabularyCard[] {
  return getCardsByGroupForLanguage(language, catalogCards).get(groupId)?.slice() ?? [];
}
