import { describe, expect, it } from "vitest";
import {
  countInventoryCards,
  filterInventoryCardMetadata,
  getInventoryCardMetadata,
} from "./inventory-selectors";
import type { InventoryCard } from "@/types/domain";

const cards: InventoryCard[] = [
  { cardId: "en:A1:word:house:noun", status: "active", correctCount: 2, addedAt: "2026-01-01T00:00:00.000Z" },
  { cardId: "de:B1:word:haus:noun", status: "learned", correctCount: 3, addedAt: "2026-01-02T00:00:00.000Z" },
  { cardId: "en:C1:word:abandon:noun", status: "active", correctCount: 0, addedAt: "2026-01-03T00:00:00.000Z" },
];

describe("inventory selectors without the vocabulary catalog", () => {
  it("counts saved inventory by stable card key metadata", () => {
    expect(countInventoryCards({ cards, language: "en", status: "active" })).toBe(2);
    expect(countInventoryCards({ cards, language: "de", status: "learned" })).toBe(1);
    expect(countInventoryCards({ cards, language: "en", status: "active", onlyWorked: true })).toBe(1);
  });

  it("derives profile metadata without materializing full card content", () => {
    expect(getInventoryCardMetadata(cards).map(({ id, language, tier, inventory }) => ({
      id,
      language,
      tier,
      status: inventory.status,
    }))).toEqual([
      { id: cards[0]!.cardId, language: "en", tier: "A1", status: "active" },
      { id: cards[1]!.cardId, language: "de", tier: "B1", status: "learned" },
      { id: cards[2]!.cardId, language: "en", tier: "C1", status: "active" },
    ]);
  });

  it("filters quiz-eligible inventory using stable keys without loading the full catalog", () => {
    expect(filterInventoryCardMetadata({ cards, language: "en", status: "active" }).map(({ id, language, tier }) => ({
      id,
      language,
      tier,
    }))).toEqual([
      { id: cards[0]!.cardId, language: "en", tier: "A1" },
      { id: cards[2]!.cardId, language: "en", tier: "C1" },
    ]);
  });
});
