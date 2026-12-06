import type {
  AwardChestResult,
  AwardQuizBonusPointsResult,
  AwardQuizPerformancePointsResult,
  AwardQuizResultPointsResult,
  AwardQuizStreakResult,
  ClaimQuizResultMedalsResult,
} from "@/features/quiz/actions";
import type { ChestTier } from "@/features/quiz/chest-rewards";
import type { QuizPerformanceRewardInput } from "@/features/quiz/quiz-performance-rewards";
import { requestNativeApi } from "./http";

async function postReward<T>(body: Record<string, unknown>, fallback: T): Promise<T> {
  try {
    const { response, data } = await requestNativeApi<T>("/api/native-entry/rewards", {
      method: "POST",
      body: JSON.stringify(body),
    });
    return response.ok ? data : fallback;
  } catch {
    return fallback;
  }
}

export function awardChestPoints(tier: ChestTier, sessionId?: string): Promise<AwardChestResult> {
  return postReward({ operation: "chest_points", tier, sessionId }, { success: false, error: "chest_reward_unavailable" });
}

export function awardQuizStreakPoints(sessionId: string, streak: number): Promise<AwardQuizStreakResult> {
  return postReward({ operation: "quiz_streak", sessionId, streak }, { success: false, error: "quiz_reward_unavailable" });
}

export function awardQuizResultPoints(sessionId: string, medals: number, cardCount?: number): Promise<AwardQuizResultPointsResult> {
  return postReward({ operation: "quiz_result", sessionId, medals, cardCount }, { success: false, error: "quiz_reward_unavailable" });
}

export function awardQuizPerformancePoints(sessionId: string, input: QuizPerformanceRewardInput): Promise<AwardQuizPerformancePointsResult> {
  return postReward({ operation: "quiz_performance", sessionId, input }, { success: false, error: "quiz_reward_unavailable" });
}

export function claimQuizResultMedals(sessionId: string, medals: number): Promise<ClaimQuizResultMedalsResult> {
  return postReward({ operation: "quiz_medals", sessionId, medals }, { success: false, error: "quiz_reward_unavailable" });
}

export function awardQuizBonusPoints(sessionId: string, bonusId: string): Promise<AwardQuizBonusPointsResult> {
  return postReward({ operation: "quiz_bonus", sessionId, bonusId }, { success: false, error: "quiz_reward_unavailable" });
}
