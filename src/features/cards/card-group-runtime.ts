import { LANGUAGE_CODES } from "@/data/languages";
import type { LanguageCode, VocabularyCard } from "@/types/domain";
import { CARD_GROUPS, type CardGroupIcon } from "./card-group-definitions";
import { getCardsForGroup } from "./card-group-queries";

export type CardGroupCatalogById = Record<CardGroupIcon, VocabularyCard[]>;

/**
 * Web fallback: resolve from the canonical catalog only when the Card Groups
 * sheet is opened. Android Vite replaces this module with its packaged,
 * language-scoped JSON catalog adapter.
 */
export async function loadCardGroupsForLanguage(language: LanguageCode): Promise<CardGroupCatalogById> {
  if (!LANGUAGE_CODES.includes(language)) throw new Error("Unsupported card-group language.");

  const { VOCABULARY_CARDS } = await import("@/data/cards");
  return Object.fromEntries(
    CARD_GROUPS.map(({ id }) => [id, getCardsForGroup(id, language, VOCABULARY_CARDS)]),
  ) as CardGroupCatalogById;
}
