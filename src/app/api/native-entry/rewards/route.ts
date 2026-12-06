import { NextResponse } from "next/server";
import { z } from "zod";
import { awardProgressGemRewardAction, awardChestGemRewardAction, spendGemAction } from "@/features/gems/gem-actions";
import type { ChestTier } from "@/features/quiz/chest-rewards";
import {
  awardChestPoints,
  awardQuizBonusPoints,
  awardQuizPerformancePoints,
  awardQuizResultPoints,
  awardQuizStreakPoints,
  claimQuizResultMedals,
} from "@/features/quiz/actions";
import { addGamePointsAction } from "@/features/games/game-actions";
import { submitReviewAction } from "@/features/reviews/actions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const chestTier = z.enum(["wood", "iron", "gold", "diamond", "emerald", "ruby"]);
const gemType = z.enum(["blue", "green", "purple"]);
const progressGemInput = z.object({
  source: z.enum(["game-level", "quiz-streak", "quiz-result"]),
  claimKey: z.string().min(1).max(160),
  level: z.number().int().optional(),
  streak: z.number().int().optional(),
  medals: z.number().int().optional(),
  cardCount: z.number().int().optional(),
}).strict();
const sessionId = z.string().min(1).max(80);
const performanceInput = z.object({
  selectedCount: z.number().int(),
  durationSeconds: z.number().int(),
  correctAnswerCount: z.number().int(),
  answeredCount: z.number().int(),
  correctCardCount: z.number().int(),
  learnedCardCount: z.number().int(),
}).strict();

const requestSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("progress_gem"), input: progressGemInput }).strict(),
  z.object({ operation: z.literal("chest_gem"), tier: chestTier, claimKey: z.string().min(1).max(160) }).strict(),
  z.object({ operation: z.literal("spend_gem"), type: gemType, amount: z.number().int(), reason: z.string().min(1).max(160) }).strict(),
  z.object({ operation: z.literal("chest_points"), tier: chestTier, sessionId: sessionId.optional() }).strict(),
  z.object({ operation: z.literal("quiz_streak"), sessionId, streak: z.number().int() }).strict(),
  z.object({ operation: z.literal("quiz_result"), sessionId, medals: z.number(), cardCount: z.number().optional() }).strict(),
  z.object({ operation: z.literal("quiz_performance"), sessionId, input: performanceInput }).strict(),
  z.object({ operation: z.literal("quiz_medals"), sessionId, medals: z.number() }).strict(),
  z.object({ operation: z.literal("quiz_bonus"), sessionId, bonusId: z.string().min(1).max(160) }).strict(),
  z.object({ operation: z.literal("game_points"), level: z.number().int() }).strict(),
  z.object({ operation: z.literal("review"), rating: z.number(), comment: z.string().max(2_000) }).strict(),
]);

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ status: "error", errorCode: "invalid_request" }, { status: 400 });
  }

  const input = parsed.data;
  let result: unknown;
  switch (input.operation) {
    case "progress_gem": result = await awardProgressGemRewardAction(input.input); break;
    case "chest_gem": result = await awardChestGemRewardAction(input.tier as ChestTier, input.claimKey); break;
    case "spend_gem": result = await spendGemAction(input.type, input.amount, input.reason); break;
    case "chest_points": result = await awardChestPoints(input.tier, input.sessionId); break;
    case "quiz_streak": result = await awardQuizStreakPoints(input.sessionId, input.streak); break;
    case "quiz_result": result = await awardQuizResultPoints(input.sessionId, input.medals, input.cardCount); break;
    case "quiz_performance": result = await awardQuizPerformancePoints(input.sessionId, input.input); break;
    case "quiz_medals": result = await claimQuizResultMedals(input.sessionId, input.medals); break;
    case "quiz_bonus": result = await awardQuizBonusPoints(input.sessionId, input.bonusId); break;
    case "game_points": result = await addGamePointsAction(input.level); break;
    case "review": result = await submitReviewAction(input.rating, input.comment); break;
  }

  const response = NextResponse.json(result);
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}
