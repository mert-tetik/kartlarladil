import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentAuthUser } from "@/features/auth/auth-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { claimMissionRewardAction, listUserMissionsAction } from "@/features/missions/mission-actions";
import { AI_PRACTICE_CHARACTERS } from "@/features/ai-practice/ai-practice-data";
import { createTranslator } from "@/i18n/dictionaries";
import type { MissionGameLevelProgress, MissionProgressSnapshot } from "@/features/missions/mission-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function responseJson(body: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

const gameLevelsSchema = z.object({
  bestMemoryLevel: z.number().int().min(0).max(1_000_000),
  bestWordChallengeLevel: z.number().int().min(0).max(1_000_000),
  bestWordMatchLevel: z.number().int().min(0).max(1_000_000),
}).strict();

const listMissionsSchema = z.object({
  operation: z.literal("list"),
  gameLevels: gameLevelsSchema,
}).strict();

function toMissionProgressSnapshot(gameLevels: MissionGameLevelProgress): MissionProgressSnapshot {
  return {
    ...gameLevels,
    totalCards: 0,
    learnedCards: 0,
    practicedCharacterIds: new Set(),
  };
}

function localizeMissions(
  missions: Awaited<ReturnType<typeof listUserMissionsAction>> extends { missions: infer T } ? T : never,
  user: NonNullable<Awaited<ReturnType<typeof getCurrentAuthUser>>>,
) {
  const t = createTranslator(user.profile.preferredUiLocale ?? "en");
  return missions.map((mission) => {
    const definition = mission.definition;
    const character = definition.characterId
      ? AI_PRACTICE_CHARACTERS.find((item) => item.id === definition.characterId)
      : undefined;
    const gameLabel = definition.game
      ? t(`games.${definition.game}.title` as Parameters<typeof t>[0])
      : undefined;
    const characterName = (user.profile.preferredLanguageCode
      ? character?.namesByLanguage[user.profile.preferredLanguageCode]
      : undefined)
      ?? character?.namesByLanguage.en;

    return {
      ...mission,
      definition: {
        ...definition,
        ...(gameLabel ? { gameLabel } : {}),
        ...(characterName ? { characterName } : {}),
      },
    };
  });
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
  if (result.status !== "success") {
    return responseJson(result as unknown as Record<string, unknown>, 500);
  }

  return responseJson({ ...result, missions: localizeMissions(result.missions, user) });
}

export async function POST(request: Request) {
  const user = await getCurrentAuthUser();
  if (!user) return responseJson({ status: "error", message: "auth_required" }, 401);

  const body: unknown = await request.json().catch(() => null);
  const listRequest = listMissionsSchema.safeParse(body);
  if (listRequest.success) {
    const result = await listUserMissionsAction(toMissionProgressSnapshot(listRequest.data.gameLevels));
    if (result.status !== "success") {
      return responseJson(result as unknown as Record<string, unknown>, 500);
    }
    return responseJson({ ...result, missions: localizeMissions(result.missions, user) });
  }

  const claimRequest = z.object({ missionId: z.string().min(1).max(120) }).strict().safeParse(body);
  if (!claimRequest.success) return responseJson({ status: "error", message: "invalid_request" }, 400);
  const result = await claimMissionRewardAction(claimRequest.data.missionId, user.id);
  return responseJson(result as unknown as Record<string, unknown>, result.status === "success" ? 200 : 409);
}
