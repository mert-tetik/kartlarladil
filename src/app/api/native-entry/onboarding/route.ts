import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentAuthUser } from "@/features/auth/auth-session";
import { isLanguageCode, isLocaleCode } from "@/data/languages";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PREFERRED_TIERS } from "@/features/auth/preferred-tier";
import { saveOnboardingProfile } from "@/features/auth/profile-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const inputSchema = z.object({
  uiLocale: z.string().max(16),
  learningLanguage: z.string().max(16),
  preferredTier: z.enum(PREFERRED_TIERS).optional(),
  profilePictureIndex: z.number().int().min(0).max(18),
}).strict();

export async function POST(request: Request) {
  const user = await getCurrentAuthUser();
  if (!user) return NextResponse.json({ status: "error", errorCode: "auth_required" }, { status: 401 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isLocaleCode(parsed.data.uiLocale) || !isLanguageCode(parsed.data.learningLanguage)) {
    return NextResponse.json({ status: "error", errorCode: "invalid_request" }, { status: 400 });
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await saveOnboardingProfile(supabase, user.id, {
    preferredUiLocale: parsed.data.uiLocale,
    preferredLanguageCode: parsed.data.learningLanguage,
    ...(parsed.data.preferredTier !== undefined ? { preferredTier: parsed.data.preferredTier } : {}),
    profilePictureIndex: parsed.data.profilePictureIndex,
  });
  if (error) return NextResponse.json({ status: "error", errorCode: "onboarding_save_failed" }, { status: 500 });
  const response = NextResponse.json({ status: "success" });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}
