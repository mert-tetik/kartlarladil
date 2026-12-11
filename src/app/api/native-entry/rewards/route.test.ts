import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({
  awardProgressGemRewardAction: vi.fn(),
  awardChestGemRewardAction: vi.fn(),
  spendGemAction: vi.fn(),
  awardChestPoints: vi.fn(),
  awardQuizBonusPoints: vi.fn(),
  awardQuizPerformancePoints: vi.fn(),
  awardQuizResultPoints: vi.fn(),
  awardQuizStreakPoints: vi.fn(),
  claimQuizResultMedals: vi.fn(),
  addGamePointsAction: vi.fn(),
  submitReviewAction: vi.fn(),
}));

vi.mock("@/features/gems/gem-actions", () => ({
  awardProgressGemRewardAction: mocks.awardProgressGemRewardAction,
  awardChestGemRewardAction: mocks.awardChestGemRewardAction,
  spendGemAction: mocks.spendGemAction,
}));
vi.mock("@/features/quiz/actions", () => ({
  awardChestPoints: mocks.awardChestPoints,
  awardQuizBonusPoints: mocks.awardQuizBonusPoints,
  awardQuizPerformancePoints: mocks.awardQuizPerformancePoints,
  awardQuizResultPoints: mocks.awardQuizResultPoints,
  awardQuizStreakPoints: mocks.awardQuizStreakPoints,
  claimQuizResultMedals: mocks.claimQuizResultMedals,
}));
vi.mock("@/features/games/game-actions", () => ({ addGamePointsAction: mocks.addGamePointsAction }));
vi.mock("@/features/reviews/actions", () => ({ submitReviewAction: mocks.submitReviewAction }));

function request(body: unknown) {
  return new Request("https://www.foxiesdeck.com/api/native-entry/rewards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("native rewards API", () => {
  beforeEach(() => vi.clearAllMocks());

  it("delegates quiz reward operations to the existing server action", async () => {
    mocks.awardQuizResultPoints.mockResolvedValue({ success: true, awarded: true, points: 100 });
    const response = await POST(request({ operation: "quiz_result", sessionId: "session-1", medals: 4, cardCount: 20 }));

    expect(mocks.awardQuizResultPoints).toHaveBeenCalledWith("session-1", 4, 20);
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    await expect(response.json()).resolves.toEqual({ success: true, awarded: true, points: 100 });
  });

  it("rejects malformed and client-identity payloads before invoking actions", async () => {
    const invalid = await POST(request({ operation: "game_points", level: 10, userId: "someone-else" }));
    const unknown = await POST(request({ operation: "not-an-operation" }));

    expect(invalid.status).toBe(400);
    expect(unknown.status).toBe(400);
    expect(mocks.addGamePointsAction).not.toHaveBeenCalled();
  });

  it("delegates spending and reviews through the same server-side action boundary", async () => {
    mocks.spendGemAction.mockResolvedValue({ success: true, balances: { blue: 1, green: 2, purple: 3 } });
    mocks.submitReviewAction.mockResolvedValue({ status: "success", message: "submitted" });

    await POST(request({ operation: "spend_gem", type: "green", amount: 2, reason: "reroll-question" }));
    await POST(request({ operation: "review", rating: 5, comment: "Great" }));

    expect(mocks.spendGemAction).toHaveBeenCalledWith("green", 2, "reroll-question");
    expect(mocks.submitReviewAction).toHaveBeenCalledWith(5, "Great");
  });
});
