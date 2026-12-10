import { describe, expect, it } from "vitest";
import { LANGUAGE_CODES } from "@/data/languages";
import { VOCABULARY_CARDS } from "@/data/cards";
import { getCardsForGroup } from "./card-groups";
import { CARD_GROUPS } from "./card-group-definitions";
import { createCardGroupCatalogAsset, hydrateCardGroupAssetCard } from "./card-group-assets";

describe("card-group offline catalog assets", () => {
  it("preserves every canonical group card and its displayed data across all languages", () => {
    for (const language of LANGUAGE_CODES) {
      const asset = createCardGroupCatalogAsset(language, VOCABULARY_CARDS);

      expect(asset.language).toBe(language);
      expect(Object.keys(asset.groups)).toEqual(CARD_GROUPS.map(({ id }) => id));
      for (const { id } of CARD_GROUPS) {
        const source = getCardsForGroup(id, language);
        const packed = asset.groups[id];
        expect(packed.map((card) => card.id)).toEqual(source.map((card) => card.id));
        expect(packed.map((card) => ({
          term: card.term,
          translation: card.translation,
          translations: card.translations,
          meanings: card.translationMeaningsByLocale,
          pronunciation: card.pronunciation,
          partOfSpeech: card.partOfSpeech,
          example: card.example,
          examples: card.examples,
        }))).toEqual(source.map((card) => ({
          term: card.term,
          translation: card.translation,
          translations: card.translations,
          meanings: card.translationMeaningsByLocale,
          pronunciation: card.pronunciation,
          partOfSpeech: card.partOfSpeech,
          example: card.example,
          examples: card.examples,
        })));
      }
    }
  }, 20_000);

  it("hydrates a display card without serializing the catalog's generated grammar", () => {
    const source = getCardsForGroup("school", "en")[0];
    const asset = createCardGroupCatalogAsset("en", [source]);
    const packed = asset.groups.school[0];
    const hydrated = hydrateCardGroupAssetCard(packed);

    expect(hydrated.id).toBe(source.id);
    expect(hydrated.examples).toEqual(source.examples);
    expect(hydrated.grammar).toEqual({ summary: "", rules: [], details: [] });
    expect(JSON.stringify(packed)).not.toContain("grammarByLocale");
  });
});
