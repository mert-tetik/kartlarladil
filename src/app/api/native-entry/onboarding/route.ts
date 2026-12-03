import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentAuthUser } from "@/features/auth/auth-session";
import { isLanguageCode, isLocaleCode } from "@/data/languages";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const inputSchema = z.object({
  uiLocale: z.string().max(16),
  learningLanguage: z.string().max(16),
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
  const { error } = await supabase.from("user_profiles").update({
    preferred_ui_locale: parsed.data.uiLocale,
    preferred_language_code: parsed.data.learningLanguage,
    profile_picture_index: parsed.data.profilePictureIndex,
    onboarding_completed: true,
    updated_at: new Date().toISOString(),
  }).eq("user_id", user.id);
  if (error) return NextResponse.json({ status: "error", errorCode: "onboarding_save_failed" }, { status: 500 });
  const response = NextResponse.json({ status: "success" });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}
