import { VOCABULARY_CARDS } from "@/data/cards";
import type { LanguageCode, VocabularyCard } from "@/types/domain";
import { getCardsForGroup as getCardsForGroupFromCatalog } from "./card-group-queries";
import { getCardGroupForCard, type CardGroupIcon } from "./card-group-definitions";

export * from "./card-group-definitions";

export function getCardsForGroup(
  groupId: CardGroupIcon,
  language: LanguageCode,
  catalogCards: readonly VocabularyCard[] = VOCABULARY_CARDS,
): VocabularyCard[] {
  return getCardsForGroupFromCatalog(groupId, language, catalogCards);
}
