import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addCloudInventoryCardAction,
  addCloudInventoryCardsAction,
  createCustomCardAction,
  listCloudInventoryAction,
  migrateLocalInventoryToCloudAction,
  resetCloudInventoryAction,
} from "./inventory-actions";

describe("Vite inventory API adapters", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads the complete cloud inventory and normalizes inventory and attempt rows", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      status: "success",
      data: {
        cards: [{ cardId: "en:book", status: "learned", correctCount: 4, addedAt: "2026-01-01", learnedAt: "2026-01-02" }],
        attempts: [{ id: "attempt-1", cardId: "en:book", selectedAnswer: "book", correctAnswer: "book", isCorrect: true, mode: "learned", createdAt: "2026-01-02" }],
      },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(listCloudInventoryAction()).resolves.toMatchObject({
      status: "success",
      data: {
        cards: [{ cardId: "en:book", status: "learned", correctCount: 4, learnedAt: "2026-01-02" }],
        attempts: [{ id: "attempt-1", cardId: "en:book", isCorrect: true, mode: "learned" }],
      },
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/inventory", expect.any(Object));
  });

  it("uses the existing server mutation service without interpreting bootstrap summaries as inventory", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      status: "success",
      data: { cards: [{ cardId: "en:book", status: "active", correctCount: 0, addedAt: "now" }], attempts: [] },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(addCloudInventoryCardAction("en:book")).resolves.toMatchObject({
      status: "success",
      data: { cards: [{ cardId: "en:book" }], attempts: [] },
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/mutate", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ operation: "add_card", sourceKey: "en:book" }),
    }));
  });

  it("preserves batch-add IDs required by the inventory store's limit reconciliation", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      status: "success",
      data: {
        cards: [{ cardId: "de:A1:word:book:noun", status: "active", correctCount: 0, addedAt: "now" }],
        attempts: [],
        addedCardIds: ["de:A1:word:book:noun"],
        remainingCardIds: ["de:A2:word:house:noun"],
      },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(addCloudInventoryCardsAction([
      "de:A1:word:book:noun",
      "de:A2:word:house:noun",
    ])).resolves.toMatchObject({
      status: "success",
      data: {
        cards: [{ cardId: "de:A1:word:book:noun" }],
        addedCardIds: ["de:A1:word:book:noun"],
        remainingCardIds: ["de:A2:word:house:noun"],
      },
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/mutate", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        operation: "add_cards",
        sourceKeys: ["de:A1:word:book:noun", "de:A2:word:house:noun"],
      }),
    }));
  });

  it("enables reset and migration through the versioned inventory endpoint", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: "success", data: { cards: [], attempts: [] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await resetCloudInventoryAction();
    await migrateLocalInventoryToCloudAction([{ cardId: "en:book", status: "active", correctCount: 0, addedAt: "now" }]);

    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/mobile/v1/inventory", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ operation: "reset" }),
    }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/mobile/v1/inventory", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ operation: "migrate", cards: [{ cardId: "en:book", status: "active", correctCount: 0, addedAt: "now" }] }),
    }));
  });

  it("posts a custom card with the stable idempotency key and canonical example shape", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: "success", data: { card: {}, vocabularyCard: {} } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const draft = {
      term: "hello", partOfSpeech: "noun", pronunciation: "he-lo", termKind: "word" as const,
      translations: {}, examples: [{ example: "Hello there.", translation: "Merhaba." }],
      definitions: {}, grammar: [],
    };

    await createCustomCardAction({
      language: "en", tier: "A1", termKind: "word", draft,
      idempotencyKey: "offline-key-0001",
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/custom-card", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: "offline-key-0001", language: "en", tier: "A1", termKind: "word",
        term: "hello", partOfSpeech: "noun", pronunciation: "he-lo", translations: {},
        examples: [{ sentence: "Hello there.", translation: "Merhaba." }], definitions: {}, grammar: [],
      }),
    }));
  });
});
