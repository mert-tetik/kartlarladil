import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({
  getCurrentAuthUser: vi.fn(),
  listUserMissionsAction: vi.fn(),
  claimMissionRewardAction: vi.fn(),
}));

vi.mock("@/features/auth/auth-session", () => ({ getCurrentAuthUser: mocks.getCurrentAuthUser }));
vi.mock("@/features/missions/mission-actions", () => ({
  listUserMissionsAction: mocks.listUserMissionsAction,
  claimMissionRewardAction: mocks.claimMissionRewardAction,
}));

function request(body: unknown) {
  return new Request("https://www.foxiesdeck.com/api/native-entry/missions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("native missions API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentAuthUser.mockResolvedValue({
      id: "user-1",
      email: "qa@example.invalid",
      profile: { preferredUiLocale: "en", preferredLanguageCode: "en" },
    });
    mocks.listUserMissionsAction.mockResolvedValue({ status: "success", missions: [] });
  });

  it("uses the shared mission rules with the local best levels sent by Vite", async () => {
    const response = await POST(request({
      operation: "list",
      gameLevels: { bestMemoryLevel: 7, bestWordChallengeLevel: 3, bestWordMatchLevel: 11 },
    }));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(mocks.listUserMissionsAction).toHaveBeenCalledWith({
      totalCards: 0,
      learnedCards: 0,
      bestMemoryLevel: 7,
      bestWordChallengeLevel: 3,
      bestWordMatchLevel: 11,
      practicedCharacterIds: new Set(),
    });
    await expect(response.json()).resolves.toMatchObject({ status: "success", missions: [] });
  });

  it("rejects malformed or identity-bearing progress before calculating missions", async () => {
    const negative = await POST(request({
      operation: "list",
      gameLevels: { bestMemoryLevel: -1, bestWordChallengeLevel: 0, bestWordMatchLevel: 0 },
    }));
    const extraIdentity = await POST(request({
      operation: "list",
      gameLevels: { bestMemoryLevel: 1, bestWordChallengeLevel: 0, bestWordMatchLevel: 0 },
      userId: "another-user",
    }));

    expect(negative.status).toBe(400);
    expect(extraIdentity.status).toBe(400);
    expect(mocks.listUserMissionsAction).not.toHaveBeenCalled();
    expect(mocks.claimMissionRewardAction).not.toHaveBeenCalled();
  });

  it("preserves the existing claim request contract", async () => {
    mocks.claimMissionRewardAction.mockResolvedValue({ status: "success", points: 100 });
    const response = await POST(request({ missionId: "learn_cards_2" }));

    expect(mocks.claimMissionRewardAction).toHaveBeenCalledWith("learn_cards_2", "user-1");
    expect(response.status).toBe(200);
  });
});
