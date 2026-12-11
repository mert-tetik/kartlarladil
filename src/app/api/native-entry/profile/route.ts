import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentAuthUser } from "@/features/auth/auth-session";
import { isLanguageCode, isLocaleCode } from "@/data/languages";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isThemePaid, THEMES } from "@/lib/themes";
import { getUserEntitlements } from "@/features/subscriptions/subscription-service";
import {
  updateUserProfilePreferences,
  type ProfilePreferenceUpdates,
} from "@/features/auth/profile-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const inputSchema = z.object({
  field: z.enum(["preferred_language_code", "preferred_ui_locale", "theme"]),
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
    : parsed.data.field === "preferred_ui_locale"
      ? isLocaleCode(parsed.data.value)
      : THEMES.some((theme) => theme.id === parsed.data.value);
  if (!valid) return responseJson({ status: "error", errorCode: "invalid_request" }, 400);

  if (parsed.data.field === "theme" && isThemePaid(parsed.data.value)) {
    const entitlements = await getUserEntitlements(user.id);
    if (entitlements.effectivePlan === "free") {
      return responseJson({ status: "error", errorCode: "theme_subscription_required" }, 403);
    }
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await updateUserProfilePreferences(supabase, user.id, {
    [parsed.data.field]: parsed.data.value,
  } as ProfilePreferenceUpdates, { returnUpdatedRow: true });
  if (error || !data) return responseJson({ status: "error", errorCode: "profile_update_failed" }, 500);
  return responseJson({ status: "success" });
}
