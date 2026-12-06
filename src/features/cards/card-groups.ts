import { VOCABULARY_CARDS } from "@/data/cards";
import type { LanguageCode, VocabularyCard } from "@/types/domain";
import { getCardGroupForCard, type CardGroupIcon } from "./card-group-definitions";

export * from "./card-group-definitions";

export function getCardsForGroup(
  groupId: CardGroupIcon,
  language: LanguageCode,
  catalogCards: readonly VocabularyCard[] = VOCABULARY_CARDS,
): VocabularyCard[] {
  return catalogCards.filter(
    (card) => card.language === language && getCardGroupForCard(card)?.id === groupId,
  );
}
