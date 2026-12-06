import { describe, expect, it } from "vitest";
import {
  getVocabularyCatalogVersion,
  getVocabularyCardMetadata,
} from "./card-catalog-runtime";

describe("card catalog runtime metadata", () => {
  it("resolves built-in language and tier from stable card keys without loading the catalog", () => {
    expect(getVocabularyCatalogVersion()).toBe(0);
    expect(getVocabularyCardMetadata("en:A2:word:house:noun")).toEqual({
      id: "en:A2:word:house:noun",
      sourceKey: "en:A2:word:house:noun",
      language: "en",
      tier: "A2",
    });
    expect(getVocabularyCatalogVersion()).toBe(0);
  });

  it("rejects keys that cannot identify a bundled catalog card", () => {
    expect(getVocabularyCardMetadata("not-a-card-id")).toBeNull();
    expect(getVocabularyCardMetadata("en:unknown:word:house:noun")).toBeNull();
  });
});
