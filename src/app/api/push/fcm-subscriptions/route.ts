import { NextResponse } from "next/server";
import { getCurrentAuthUser } from "@/features/auth/auth-session";
import { firebasePushSubscriptionSchema } from "@/features/push/push-schema";
import { PUSH_APP_SURFACE } from "@/features/push/push-types";
import { isFirebaseMessagingConfigured } from "@/features/push/firebase-cloud-messaging";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function responseJson(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store, private" },
  });
}

export async function POST(request: Request) {
  const user = await getCurrentAuthUser();
  if (!user) return responseJson({ errorCode: "auth_required" }, 401);

  const parsed = firebasePushSubscriptionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return responseJson({ errorCode: "invalid_request" }, 400);
  if (!isFirebaseMessagingConfigured()) {
    return responseJson({ errorCode: "push_not_configured" }, 503);
  }

  const { token } = parsed.data;
  const admin = createSupabaseAdminClient();
  const now = new Date().toISOString();
  const { error: subscriptionError } = await admin.from("push_subscriptions").upsert({
    user_id: user.id,
    endpoint: `fcm:${token}`,
    subscription: { provider: "fcm", token },
    app_surface: PUSH_APP_SURFACE,
    permission_state: "granted",
    is_active: true,
    last_active_at: now,
    cooldown_until: null,
    last_inactivity_stage: 0,
  }, { onConflict: "endpoint" });

  if (subscriptionError) {
    return responseJson({ errorCode: "upsert_failed" }, 500);
  }

  const { error: profileError } = await admin
    .from("user_profiles")
    .update({ push_marketing_enabled: true })
    .eq("user_id", user.id);
  if (profileError) return responseJson({ errorCode: "profile_update_failed" }, 500);

  return responseJson({ ok: true });
}

export async function DELETE(request: Request) {
  const user = await getCurrentAuthUser();
  if (!user) return responseJson({ errorCode: "auth_required" }, 401);

  const body = await request.json().catch(() => ({}));
  const parsed = firebasePushSubscriptionSchema.partial().strict().safeParse(body);
  if (!parsed.success) return responseJson({ errorCode: "invalid_request" }, 400);

  const admin = createSupabaseAdminClient();
  let query = admin
    .from("push_subscriptions")
    .update({ is_active: false, cooldown_until: null })
    .eq("user_id", user.id)
    .eq("app_surface", PUSH_APP_SURFACE)
    .contains("subscription", { provider: "fcm" });
  if (parsed.data.token) query = query.eq("endpoint", `fcm:${parsed.data.token}`);

  const { error: subscriptionError } = await query;
  if (subscriptionError) return responseJson({ errorCode: "unsubscribe_failed" }, 500);

  const { error: profileError } = await admin
    .from("user_profiles")
    .update({ push_marketing_enabled: false })
    .eq("user_id", user.id);
  if (profileError) return responseJson({ errorCode: "profile_update_failed" }, 500);

  return responseJson({ ok: true });
}
