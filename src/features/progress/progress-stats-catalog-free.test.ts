import { describe, expect, it } from "vitest";
import { calculateProgressStatsFromInventory } from "./progress-stats";
import type { InventoryCard } from "@/types/domain";

describe("progress stats without the vocabulary catalog", () => {
  it("preserves card, tier, language, and learned-point totals using stable inventory keys", () => {
    const cards: InventoryCard[] = [
      { cardId: "en:A1:word:house:noun", status: "learned", correctCount: 2, addedAt: "2026-01-01T00:00:00.000Z" },
      { cardId: "de:B2:word:haus:noun", status: "active", correctCount: 1, addedAt: "2026-01-02T00:00:00.000Z" },
    ];

    const result = calculateProgressStatsFromInventory(cards);

    expect(result.totalCards).toBe(2);
    expect(result.learnedCards).toBe(1);
    expect(result.activeCards).toBe(1);
    expect(result.totalPoints).toBe(50);
    expect(result.tierStats.find(({ tier }) => tier === "A1")).toMatchObject({ total: 1, learned: 1, points: 50 });
    expect(result.languageStats.find(({ language }) => language === "de")).toMatchObject({ total: 1, learned: 0, points: 0 });
  });
});
