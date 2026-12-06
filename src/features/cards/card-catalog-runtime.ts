import { LANGUAGE_CODES } from "@/data/languages";
import { TIERS } from "@/data/tiers";
import type { LanguageCode, Tier, VocabularyCard } from "@/types/domain";

export interface VocabularyCardMetadata {
  id: string;
  sourceKey: string;
  language: LanguageCode;
  tier: Tier;
}

let catalogCards: readonly VocabularyCard[] = [];
let catalogById = new Map<string, VocabularyCard>();
let catalogVersion = 0;
const catalogListeners = new Set<() => void>();

export function registerVocabularyCatalog(cards: readonly VocabularyCard[]) {
  if (catalogCards === cards) return;

  catalogCards = cards;
  catalogById = new Map(cards.map((card) => [card.id, card]));
  catalogVersion += 1;
  catalogListeners.forEach((listener) => listener());
}

export function getRegisteredVocabularyCards(): readonly VocabularyCard[] {
  return catalogCards;
}

export function getRegisteredVocabularyCard(cardId: string): VocabularyCard | undefined {
  return catalogById.get(cardId);
}

export function getVocabularyCardMetadata(cardId: string): VocabularyCardMetadata | null {
  const card = getRegisteredVocabularyCard(cardId);
  if (card) {
    return {
      id: card.id,
      sourceKey: card.sourceKey,
      language: card.language,
      tier: card.tier,
    };
  }

  const [language, tier] = cardId.split(":", 3);
  if (
    !LANGUAGE_CODES.includes(language as LanguageCode) ||
    !TIERS.includes(tier as Tier)
  ) {
    return null;
  }

  return {
    id: cardId,
    sourceKey: cardId,
    language: language as LanguageCode,
    tier: tier as Tier,
  };
}

export function subscribeVocabularyCatalog(listener: () => void) {
  catalogListeners.add(listener);
  return () => catalogListeners.delete(listener);
}

export function getVocabularyCatalogVersion() {
  return catalogVersion;
}
