import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProgressStatsProvider } from "@/features/progress/progress-client";
import { activateViteOfflineRuntime, setViteNetworkOnline } from "@/lib/vite-offline-runtime";

const mocks = vi.hoisted(() => {
  const inventoryState = {
    cards: [{ cardId: "en:offline-local-card", status: "active", correctCount: 0, addedAt: "2026-12-13T00:00:00.000Z" }],
    attempts: [],
    ownerUserId: null as string | null,
    hydrated: true,
    cloudEnabled: false,
    cloudLoading: false,
    cloudLoadComplete: true,
    cloudError: "",
    setCloudEnabled: vi.fn(),
    setOwnerUserId: vi.fn((userId: string | null) => { inventoryState.ownerUserId = userId; }),
    clearLocalInventory: vi.fn(),
    loadCloudInventory: vi.fn(async () => undefined),
    migrateLocalInventoryToCloud: vi.fn(async () => undefined),
    setActiveCardLimit: vi.fn(),
  };

  return {
    inventoryState,
    user: { id: "offline-user", profile: null },
    refreshProfile: vi.fn(),
  };
});

vi.mock("@/features/auth/auth-client", () => ({
  useAuthSession: () => ({ user: mocks.user, isSessionReady: true, refreshProfile: mocks.refreshProfile }),
}));

vi.mock("@/features/inventory/inventory-store", () => {
  const useInventoryStore = Object.assign(
    (selector: (state: typeof mocks.inventoryState) => unknown) => selector(mocks.inventoryState),
    { getState: () => mocks.inventoryState },
  );
  return { useInventoryStore };
});

vi.mock("@/features/subscriptions/subscription-client", () => ({
  useSubscription: () => ({ entitlements: null }),
}));

vi.mock("@/features/cards/use-vocabulary-catalog", () => ({
  useVocabularyCatalogVersion: () => 0,
}));

vi.mock("@/features/progress/progress-stats", () => {
  const stats = {
    totalPoints: 0,
    totalCards: 0,
    activeCards: 0,
    learnedCards: 0,
    pointsToNextRank: 0,
    rankProgressPercent: 0,
    rank: {},
    tierStats: [],
    languageStats: [],
  };
  return {
    EMPTY_PROGRESS_STATS: stats,
    calculateProgressStats: () => stats,
    calculateProgressStatsFromInventory: () => stats,
    mergeBonusPoints: () => stats,
  };
});

describe("ProgressStatsProvider offline inventory migration", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mocks.inventoryState.ownerUserId = null;
    mocks.inventoryState.setCloudEnabled.mockClear();
    mocks.inventoryState.setOwnerUserId.mockClear();
    mocks.inventoryState.loadCloudInventory.mockClear();
    mocks.inventoryState.migrateLocalInventoryToCloud.mockClear();
    mocks.inventoryState.migrateLocalInventoryToCloud.mockImplementation(async () => {
      mocks.inventoryState.cloudError = "";
    });
    activateViteOfflineRuntime();
    setViteNetworkOnline(false);
  });

  it("keeps guest cards local while offline and merges them when connectivity returns", async () => {
    window.localStorage.setItem("foxiesdeck:cloud-migrated:v1:offline-user", "1");
    render(<ProgressStatsProvider><div>landing</div></ProgressStatsProvider>);

    await waitFor(() => expect(mocks.inventoryState.ownerUserId).toBe("offline-user"));
    expect(mocks.inventoryState.migrateLocalInventoryToCloud).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("foxiesdeck:cloud-migrated:v1:offline-user")).toBeNull();

    act(() => setViteNetworkOnline(true));

    await waitFor(() => expect(mocks.inventoryState.migrateLocalInventoryToCloud).toHaveBeenCalledOnce());
    expect(window.localStorage.getItem("foxiesdeck:cloud-migrated:v1:offline-user")).toBe("1");
  });
});
