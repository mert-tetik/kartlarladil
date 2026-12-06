import { NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteAccountAction,
  logoutAction,
  resetPasswordAction,
  updatePasswordAction,
  updateProfileAction,
  updateProfilePictureAction,
} from "@/features/auth/actions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const requestSchema = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("update_profile"),
    displayName: z.string().max(80),
    preferredLanguageCode: z.string().max(20),
    preferredUiLocale: z.string().max(20),
    preferredTier: z.string().max(10),
    leaderboardVisible: z.boolean(),
  }).strict(),
  z.object({ operation: z.literal("update_profile_picture"), profilePictureIndex: z.number().int() }).strict(),
  z.object({ operation: z.literal("reset_password"), email: z.string().max(320) }).strict(),
  z.object({ operation: z.literal("update_password"), password: z.string().max(256), confirmPassword: z.string().max(256) }).strict(),
  z.object({ operation: z.literal("delete_account"), confirmation: z.string().max(100) }).strict(),
  z.object({ operation: z.literal("logout"), mobileLogout: z.enum(["0", "1"]) }).strict(),
]);

function actionForm(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

function isRedirectSignal(error: unknown) {
  return typeof error === "object" && error !== null &&
    "digest" in error && typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT");
}

function json(body: unknown, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function POST(request: Request) {
  const size = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(size) && size > 32_000) return json({ status: "error", message: "request_too_large" }, 413);

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ status: "error", message: "invalid_request" }, 400);

  const idleState = { status: "idle" as const, message: "" };
  switch (parsed.data.operation) {
    case "update_profile": {
      const data = parsed.data;
      const result = await updateProfileAction(idleState, actionForm({
        displayName: data.displayName,
        preferredLanguageCode: data.preferredLanguageCode,
        preferredUiLocale: data.preferredUiLocale,
        preferredTier: data.preferredTier,
        leaderboardVisible: data.leaderboardVisible ? "on" : "",
      }));
      return json(result);
    }
    case "update_profile_picture":
      return json(await updateProfilePictureAction(parsed.data.profilePictureIndex));
    case "reset_password":
      return json(await resetPasswordAction(idleState, actionForm({ email: parsed.data.email })));
    case "update_password":
      return json(await updatePasswordAction(idleState, actionForm({
        password: parsed.data.password,
        confirmPassword: parsed.data.confirmPassword,
      })));
    case "delete_account":
      try {
        return json(await deleteAccountAction(idleState, actionForm({ confirmation: parsed.data.confirmation })));
      } catch (error) {
        if (isRedirectSignal(error)) return json({ status: "success", message: "" });
        throw error;
      }
    case "logout":
      try {
        await logoutAction(actionForm({ mobileLogout: parsed.data.mobileLogout }));
      } catch (error) {
        if (!isRedirectSignal(error)) throw error;
      }
      return json({ status: "success", message: "" });
  }
}
