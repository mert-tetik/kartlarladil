import { afterEach, describe, expect, it, vi } from "vitest";
import { gzipSync } from "node:zlib";
import { CARD_GROUPS } from "@/features/cards/card-group-definitions";

const manifestUrl = "/_vite-poc/assets/card-group-catalog-manifest.json";
const catalogUrl = "/_vite-poc/assets/card-group-catalog-en-aaaaaaaaaaaaaaaa.json.gzbin";

describe("packaged Vite card-group catalog adapter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("fetches only the manifest and requested language asset, then memoizes it", async () => {
    const { loadCardGroupsForLanguage } = await import("./card-group-runtime");
    const schoolCard = {
      id: "en:A1:word:book:noun",
      sourceKey: "en:A1:word:book:noun",
      englishKey: "book",
      language: "en",
      tier: "A1",
      termKind: "word",
      term: "book",
      translation: "kitap",
      translations: { tr: "kitap" },
      translationMeaningsByLocale: { tr: ["kitap"] },
      pronunciation: "bʊk",
      partOfSpeech: "noun",
      example: "I read a book.",
      exampleTranslation: "Bir kitap okurum.",
      examples: [{ id: "daily", context: "daily", label: "Daily use", sentence: "I read a book.", translation: "", translations: {} }],
    };
    const groups = Object.fromEntries(CARD_GROUPS.map(({ id }) => [id, id === "school" ? [schoolCard] : []]));
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === manifestUrl) {
        return Response.json({ version: 1, languages: { en: catalogUrl } });
      }
      if (url === catalogUrl) {
        return new Response(gzipSync(JSON.stringify({ version: 1, language: "en", groups })), {
          headers: { "content-type": "application/json", "content-encoding": "gzip" },
        });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const first = await loadCardGroupsForLanguage("en");
    const second = await loadCardGroupsForLanguage("en");

    expect(first).toBe(second);
    expect(first.school[0]).toMatchObject({ id: schoolCard.id, term: "book", grammar: { summary: "" } });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([manifestUrl, catalogUrl]);
  });

  it("rejects a catalog path outside the packaged Vite asset namespace", async () => {
    const { loadCardGroupsForLanguage } = await import("./card-group-runtime");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      version: 1,
      languages: { en: "https://attacker.invalid/catalog.json" },
    })));

    await expect(loadCardGroupsForLanguage("en")).rejects.toThrow("missing from this app bundle");
  });
});
