import type { InventoryCard, LanguageCode, Tier, VocabularyCard } from "@/types/domain";

const CARD_TIERS: readonly Tier[] = ["A1", "A2", "B1", "B2", "C1"];
export const EASY_LEARNING_CATALOG_CANDIDATE_LIMIT = 256;
export const DECK_ADDITION_CARD_COUNT = 10;

export function createQuizFeatureRandom(seed: string) {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  }

  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(values: readonly T[], random: () => number) {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex]!, shuffled[index]!];
  }
  return shuffled;
}

function getEffectiveCatalogCards(
  catalogCards: readonly VocabularyCard[],
  customCards: readonly VocabularyCard[],
) {
  const customBySourceKey = new Map(customCards.map((card) => [card.sourceKey, card]));
  return [
    ...catalogCards.filter((card) => !customBySourceKey.has(card.sourceKey)),
    ...customCards,
  ];
}

function getOwnedCardIndexes(
  inventory: readonly InventoryCard[],
  languageCards: readonly VocabularyCard[],
) {
  const ownedKeys = new Set<string>();
  const ownedTierCounts: Record<Tier, number> = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0 };
  const cardByInventoryId = new Map<string, VocabularyCard>();

  for (const card of languageCards) {
    cardByInventoryId.set(card.id, card);
    cardByInventoryId.set(card.sourceKey, card);
  }

  for (const inventoryCard of inventory) {
    ownedKeys.add(inventoryCard.cardId);
    const ownedCard = cardByInventoryId.get(inventoryCard.cardId);
    if (!ownedCard) continue;
    ownedKeys.add(ownedCard.id);
    ownedKeys.add(ownedCard.sourceKey);
    ownedTierCounts[ownedCard.tier] += 1;
  }

  return { ownedKeys, ownedTierCounts };
}

/** Selects the same weighted, unowned word suggestions the result screen used to select locally. */
export function selectDeckAdditionCards(
  inventory: readonly InventoryCard[],
  language: LanguageCode,
  catalogCards: readonly VocabularyCard[],
  customCards: readonly VocabularyCard[],
  random: () => number = Math.random,
) {
  const languageCards = getEffectiveCatalogCards(catalogCards, customCards)
    .filter((card) => card.language === language);
  const { ownedKeys, ownedTierCounts } = getOwnedCardIndexes(inventory, languageCards);
  const hasOwnedTierWeights = CARD_TIERS.some((tier) => ownedTierCounts[tier] > 0);
  const allowedTiers = hasOwnedTierWeights
    ? CARD_TIERS.filter((tier) => ownedTierCounts[tier] > 0)
    : CARD_TIERS;
  const candidatesByTier = new Map<Tier, VocabularyCard[]>(allowedTiers.map((tier) => [tier, []]));

  for (const card of languageCards) {
    if (card.termKind !== "word" || ownedKeys.has(card.id) || ownedKeys.has(card.sourceKey)) continue;
    candidatesByTier.get(card.tier)?.push(card);
  }

  const selected: VocabularyCard[] = [];
  while (selected.length < DECK_ADDITION_CARD_COUNT) {
    const availableTiers = allowedTiers.filter((tier) => (candidatesByTier.get(tier)?.length ?? 0) > 0);
    if (availableTiers.length === 0) break;

    const totalWeight = availableTiers.reduce(
      (total, tier) => total + (hasOwnedTierWeights ? ownedTierCounts[tier] : 1),
      0,
    );
    let weightedChoice = random() * totalWeight;
    let selectedTier = availableTiers[availableTiers.length - 1]!;
    for (const tier of availableTiers) {
      weightedChoice -= hasOwnedTierWeights ? ownedTierCounts[tier] : 1;
      if (weightedChoice < 0) {
        selectedTier = tier;
        break;
      }
    }

    const tierCards = candidatesByTier.get(selectedTier)!;
    const cardIndex = Math.min(tierCards.length - 1, Math.floor(random() * tierCards.length));
    selected.push(tierCards.splice(cardIndex, 1)[0]!);
  }

  return selected;
}

/**
 * Prepares a bounded random reserve for easy-learning batches. The quiz UI can
 * fill its five-card batch without importing the full catalog on the main
 * thread; a reserve substantially larger than the maximum batch also absorbs
 * duplicate terms and the batch's already-selected inventory cards.
 */
export function selectEasyLearningCatalogCandidates(
  inventory: readonly InventoryCard[],
  language: LanguageCode,
  catalogCards: readonly VocabularyCard[],
  random: () => number = Math.random,
) {
  const languageCards = catalogCards.filter((card) => card.language === language);
  const { ownedKeys } = getOwnedCardIndexes(inventory, languageCards);
  return shuffle(
    languageCards.filter((card) => !ownedKeys.has(card.id) && !ownedKeys.has(card.sourceKey)),
    random,
  ).slice(0, EASY_LEARNING_CATALOG_CANDIDATE_LIMIT);
}
