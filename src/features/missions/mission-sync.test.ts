import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  inventoryState: vi.fn(),
  gameState: vi.fn(),
  syncAction: vi.fn(),
}));

vi.mock("@/features/inventory/inventory-store", () => ({
  useInventoryStore: { getState: mocks.inventoryState },
}));

vi.mock("@/features/games/game-progress-store", () => ({
  useGameProgressStore: { getState: mocks.gameState },
}));

vi.mock("./mission-actions", () => ({
  syncMissionProgressAction: mocks.syncAction,
}));

import { syncMissionsFromClientState } from "./mission-sync";

describe("syncMissionsFromClientState", () => {
  afterEach(() => vi.clearAllMocks());

  it("sends current local game best-levels and inventory progress to shared mission rules", async () => {
    mocks.inventoryState.mockReturnValue({
      cards: [{ status: "active" }, { status: "learned" }, { status: "learned" }],
    });
    mocks.gameState.mockReturnValue({
      getProgress: (game: string) => ({
        memory: { bestLevel: 8 },
        wordChallenge: { bestLevel: 4 },
        wordMatch: { bestLevel: 12 },
      }[game]),
    });
    mocks.syncAction.mockResolvedValue({ status: "success", missions: [] });

    await syncMissionsFromClientState();

    expect(mocks.syncAction).toHaveBeenCalledWith({
      totalCards: 3,
      learnedCards: 2,
      bestMemoryLevel: 8,
      bestWordChallengeLevel: 4,
      bestWordMatchLevel: 12,
      practicedCharacterIds: new Set(),
    });
  });

  it("keeps game completion non-blocking if best-effort mission sync fails", async () => {
    mocks.inventoryState.mockReturnValue({ cards: [] });
    mocks.gameState.mockReturnValue({ getProgress: () => ({ bestLevel: 0 }) });
    mocks.syncAction.mockRejectedValue(new Error("offline"));

    await expect(syncMissionsFromClientState()).resolves.toBeUndefined();
  });
});
