import { customCardRegistry } from "@/features/cards/custom-card-registry";
import { getRegisteredVocabularyCard, getVocabularyCardMetadata } from "@/features/cards/card-catalog-runtime";
import type { CardStatus, InventoryCard, LanguageCode, Tier, VocabularyCard } from "@/types/domain";
import { getInventoryCardLanguage } from "./active-card-limits";

export interface InventoryCardView {
  inventory: InventoryCard;
  card: VocabularyCard;
}

export interface InventoryCardMetadataView {
  inventory: InventoryCard;
  id: string;
  sourceKey: string;
  language: LanguageCode;
  tier: Tier;
}

export function isLearnedInventoryCard(inventory?: Pick<InventoryCard, "status">) {
  return typeof inventory?.status === "string" && inventory.status.trim().toLowerCase() === "learned";
}

export function joinInventoryCards(cards: readonly InventoryCard[]): InventoryCardView[] {
  return cards.flatMap((inventory) => {
    const card = customCardRegistry.findBySourceKey(inventory.cardId)
      ?? customCardRegistry.findById(inventory.cardId)
      ?? getRegisteredVocabularyCard(inventory.cardId);
    return card ? [{ inventory, card }] : [];
  });
}

export function countInventoryCards(input: {
  cards: readonly InventoryCard[];
  language?: LanguageCode | "all";
  status?: CardStatus | "all";
  onlyWorked?: boolean;
}): number {
  let count = 0;

  for (const inventory of input.cards) {
    const normalizedStatus = typeof inventory.status === "string" ? inventory.status.trim().toLowerCase() : "";
    if (input.status && input.status !== "all" && normalizedStatus !== input.status) continue;
    if (input.onlyWorked && inventory.correctCount <= 0) continue;

    const language = getInventoryCardLanguage(inventory.cardId);
    if (input.language && input.language !== "all" && language !== input.language) continue;
    if (!language && input.language && input.language !== "all") continue;

    count += 1;
  }

  return count;
}

export function getInventoryCardMetadata(cards: readonly InventoryCard[]): InventoryCardMetadataView[] {
  return cards.flatMap((inventory) => {
    const customCard = customCardRegistry.findBySourceKey(inventory.cardId)
      ?? customCardRegistry.findById(inventory.cardId);
    const metadata = customCard
      ? {
          id: customCard.id,
          sourceKey: customCard.sourceKey,
          language: customCard.language,
          tier: customCard.tier,
        }
      : getVocabularyCardMetadata(inventory.cardId);

    return metadata ? [{ inventory, ...metadata }] : [];
  });
}

export function filterInventoryCardMetadata(input: {
  cards: readonly InventoryCard[];
  language?: LanguageCode | "all";
  status?: CardStatus | "all";
}): InventoryCardMetadataView[] {
  return getInventoryCardMetadata(input.cards).filter(({ inventory, language }) => {
    const languageMatches = !input.language || input.language === "all" || language === input.language;
    const normalizedStatus = typeof inventory.status === "string" ? inventory.status.trim().toLowerCase() : "";
    const statusMatches = !input.status || input.status === "all" || normalizedStatus === input.status;
    return languageMatches && statusMatches;
  });
}

export function hasCompleteInventoryCardData(cards: readonly InventoryCard[]): boolean {
  return joinInventoryCards(cards).length === cards.length;
}

export function filterInventoryCards(input: {
  cards: InventoryCard[];
  language?: LanguageCode | "all";
  status?: CardStatus | "all";
}) {
  return joinInventoryCards(input.cards).filter(({ inventory, card }) => {
    const languageMatches = !input.language || input.language === "all" || card.language === input.language;
    const normalizedStatus = typeof inventory.status === "string" ? inventory.status.trim().toLowerCase() : "";
    const statusMatches = !input.status || input.status === "all" || normalizedStatus === input.status;

    return languageMatches && statusMatches;
  });
}
