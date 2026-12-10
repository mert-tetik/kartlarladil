import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getVocabularyCatalogVersion } from "@/features/cards/card-catalog-runtime";
import { customCardRegistry } from "@/features/cards/custom-card-registry";
import type { VocabularyCard } from "@/types/domain";

const mocks = vi.hoisted(() => ({
  enqueueCardPronunciation: vi.fn(),
  repositoryModuleLoaded: vi.fn(),
  repositoryFindById: vi.fn(),
  store: {
    cards: [] as Array<{ cardId: string }>,
    hydrated: true,
    cloudEnabled: true,
    cloudLoading: false,
    ownerUserId: "pronunciation-queue-user",
    pendingCardIds: new Set<string>(),
  },
  user: { id: "pronunciation-queue-user" },
}));

vi.mock("@/features/auth/auth-client", () => ({
  useAuthSession: () => ({ user: mocks.user }),
}));

vi.mock("@/features/inventory/inventory-store", () => ({
  useInventoryStore: (selector: (state: typeof mocks.store) => unknown) => selector(mocks.store),
}));

vi.mock("@/features/cards/card-pronunciation-client", () => ({
  enqueueCardPronunciation: mocks.enqueueCardPronunciation,
  hydrateCardPronunciationCache: vi.fn(),
  shouldQueueCardPronunciation: (card: { sourceKey: string; pronunciation: string }) =>
    card.sourceKey.startsWith("custom:") && !card.pronunciation.trim(),
}));

vi.mock("@/features/cards/card-repository", () => {
  mocks.repositoryModuleLoaded();
  return { localCardRepository: { findById: mocks.repositoryFindById } };
});

import { getMissingCustomCardPronunciationSourceKeys, CardPronunciationQueue } from "./card-pronunciation-queue";

function makeCustomCard(id: string, sourceKey: string, pronunciation: string): VocabularyCard {
  return { id, sourceKey, pronunciation } as VocabularyCard;
}

describe("custom card pronunciation startup queue", () => {
  beforeEach(() => {
    mocks.enqueueCardPronunciation.mockClear();
    mocks.repositoryModuleLoaded.mockClear();
    mocks.repositoryFindById.mockClear();
    mocks.store.cards = [];
    mocks.store.pendingCardIds = new Set();
    vi.stubGlobal("requestIdleCallback", (callback: () => void) => {
      callback();
      return 1;
    });
    vi.stubGlobal("cancelIdleCallback", vi.fn());
  });

  afterEach(() => {
    cleanup();
    customCardRegistry.clear();
    vi.unstubAllGlobals();
  });

  it("queues only registered custom cards with missing pronunciation without initializing the catalog", () => {
    const catalogVersionBefore = getVocabularyCatalogVersion();
    const missingPronunciation = makeCustomCard(
      "custom:user-1:card-1",
      "custom:user-1:card-1",
      "",
    );
    const hasPronunciation = makeCustomCard(
      "custom:user-1:card-2",
      "custom:user-1:card-2",
      "haush",
    );
    customCardRegistry.register(missingPronunciation);
    customCardRegistry.register(hasPronunciation);

    expect(getMissingCustomCardPronunciationSourceKeys(
      [missingPronunciation.id, hasPronunciation.sourceKey, "de:A1:word:house:noun"],
      new Set(),
    )).toEqual([missingPronunciation.sourceKey]);
    expect(getVocabularyCatalogVersion()).toBe(catalogVersionBefore);
  });

  it("skips pending inventory IDs and resolves custom cards by source key", () => {
    const catalogVersionBefore = getVocabularyCatalogVersion();
    const customCard = makeCustomCard(
      "custom:user-1:alias",
      "custom:user-1:canonical",
      "",
    );
    customCardRegistry.register(customCard);

    expect(getMissingCustomCardPronunciationSourceKeys(
      [customCard.id, customCard.sourceKey],
      new Set([customCard.id]),
    )).toEqual([customCard.sourceKey]);
    expect(getVocabularyCatalogVersion()).toBe(catalogVersionBefore);
  });

  it("does not import the full catalog repository for a returning user with a built-in card", async () => {
    const builtInCardId = "de:A1:word:house:noun";
    const catalogVersionBefore = getVocabularyCatalogVersion();
    mocks.store.cards = [{ cardId: builtInCardId }];

    render(<CardPronunciationQueue />);

    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    expect(mocks.repositoryModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.enqueueCardPronunciation).not.toHaveBeenCalled();
    expect(getVocabularyCatalogVersion()).toBe(catalogVersionBefore);
  });
});
