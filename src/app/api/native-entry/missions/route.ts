import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentAuthUser } from "@/features/auth/auth-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { claimMissionRewardAction, listUserMissionsAction } from "@/features/missions/mission-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function responseJson(body: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function GET() {
  const user = await getCurrentAuthUser();
  if (!user) return responseJson({ errorCode: "auth_required" }, 401);
  const supabase = await createSupabaseServerClient();
  const [{ count: totalCards }, { count: learnedCards }, { data: practicedCharacters }] = await Promise.all([
    supabase.from("user_cards").select("*", { count: "exact", head: true }).eq("user_id", user.id),
    supabase.from("user_cards").select("*", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "learned"),
    supabase.from("ai_practice_scores").select("character_id").eq("user_id", user.id),
  ]);
  const result = await listUserMissionsAction({
    totalCards: totalCards ?? 0,
    learnedCards: learnedCards ?? 0,
    bestMemoryLevel: 0,
    bestWordChallengeLevel: 0,
    bestWordMatchLevel: 0,
    practicedCharacterIds: new Set((practicedCharacters ?? []).map((row) => String(row.character_id))),
  });
  return responseJson(result as unknown as Record<string, unknown>, result.status === "success" ? 200 : 500);
}

export async function POST(request: Request) {
  const user = await getCurrentAuthUser();
  if (!user) return responseJson({ status: "error", message: "auth_required" }, 401);
  const parsed = z.object({ missionId: z.string().min(1).max(120) }).strict().safeParse(await request.json().catch(() => null));
  if (!parsed.success) return responseJson({ status: "error", message: "invalid_request" }, 400);
  const result = await claimMissionRewardAction(parsed.data.missionId, user.id);
  return responseJson(result as unknown as Record<string, unknown>, result.status === "success" ? 200 : 409);
}
