import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentAuthUser } from "@/features/auth/auth-session";
import {
  addCloudInventoryCardAction,
  addCloudInventoryCardsAction,
  recordCloudPracticeAttemptAction,
  removeCloudInventoryCardAction,
} from "@/features/inventory/cloud-actions";
import { buildNativeEntryBootstrap } from "@/features/native-entry/native-entry-bootstrap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const sourceKey = z.string().trim().min(1).max(240);
const mutationId = z.string().uuid().optional();
const mutationSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("add_card"), sourceKey, mutationId }).strict(),
  z.object({ operation: z.literal("add_cards"), sourceKeys: z.array(sourceKey).min(1).max(100), mutationId }).strict(),
  z.object({ operation: z.literal("remove_card"), sourceKey, mutationId }).strict(),
  z.object({
    operation: z.literal("practice"),
    cardId: sourceKey,
    selectedAnswer: z.string().max(500),
    correctAnswer: z.string().max(500),
    isCorrect: z.boolean(),
    mode: z.enum(["active", "learned"]),
    mutationId,
  }).strict(),
]);

function responseJson(body: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function POST(request: Request) {
  const user = await getCurrentAuthUser();
  if (!user) return responseJson({ status: "error", errorCode: "auth_required" }, 401);

  const parsed = mutationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return responseJson({ status: "error", errorCode: "invalid_request" }, 400);

  let result;
  switch (parsed.data.operation) {
    case "add_card":
      result = await addCloudInventoryCardAction(parsed.data.sourceKey);
      break;
    case "add_cards":
      result = await addCloudInventoryCardsAction([...new Set(parsed.data.sourceKeys)]);
      break;
    case "remove_card":
      result = await removeCloudInventoryCardAction(parsed.data.sourceKey);
      break;
    case "practice":
      result = await recordCloudPracticeAttemptAction(parsed.data);
      break;
  }

  if (result.status === "error") {
    return responseJson({ status: "error", message: result.message, errorCode: result.errorCode }, 409);
  }

  try {
    return responseJson({ status: "success", bootstrap: await buildNativeEntryBootstrap() });
  } catch {
    return responseJson({ status: "error", errorCode: "bootstrap_unavailable" }, 503);
  }
}
