import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentAuthUser } from "@/features/auth/auth-session";
import { isLanguageCode, isLocaleCode } from "@/data/languages";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const inputSchema = z.object({
  field: z.enum(["preferred_language_code", "preferred_ui_locale"]),
  value: z.string().min(1).max(16),
}).strict();

function responseJson(body: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function POST(request: Request) {
  const user = await getCurrentAuthUser();
  if (!user) return responseJson({ status: "error", errorCode: "auth_required" }, 401);
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return responseJson({ status: "error", errorCode: "invalid_request" }, 400);
  const valid = parsed.data.field === "preferred_language_code"
    ? isLanguageCode(parsed.data.value)
    : isLocaleCode(parsed.data.value);
  if (!valid) return responseJson({ status: "error", errorCode: "invalid_request" }, 400);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("user_profiles")
    .update({ [parsed.data.field]: parsed.data.value, updated_at: new Date().toISOString() })
    .eq("user_id", user.id);
  if (error) return responseJson({ status: "error", errorCode: "profile_update_failed" }, 500);
  return responseJson({ status: "success" });
}
