import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentAuthUser } from "@/features/auth/auth-session";
import {
  addCloudInventoryCardAction,
  addCloudInventoryCardsAction,
  recordCloudPracticeAttemptAction,
  removeCloudInventoryCardAction,
} from "@/features/inventory/cloud-actions";
import {
  markCardLearnedWithGemAction,
  removeCardWithGemAction,
} from "@/features/gems/gem-actions";
import { buildNativeEntryBootstrap } from "@/features/native-entry/native-entry-bootstrap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const sourceKey = z.string().trim().min(1).max(240);
const mutationId = z.string().uuid().optional();
const optimisticCard = z.object({
  id: z.string().max(240).optional(),
  sourceKey: z.string().max(240).optional(),
  term: z.string().max(500).optional(),
  translation: z.string().max(500).optional(),
  pronunciation: z.string().max(500).optional(),
  example: z.string().max(2_000).optional(),
  definition: z.string().max(2_000).optional(),
  language: z.string().max(20).optional(),
  tier: z.string().max(10).optional(),
  termKind: z.string().max(40).optional(),
}).passthrough();
const mutationSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("add_card"), sourceKey, card: optimisticCard.optional(), mutationId }).strict(),
  z.object({ operation: z.literal("add_cards"), sourceKeys: z.array(sourceKey).min(1).max(100), cards: z.array(optimisticCard).max(100).optional(), mutationId }).strict(),
  z.object({ operation: z.literal("remove_card"), sourceKey, mutationId }).strict(),
  z.object({
    operation: z.literal("gem_card_action"),
    sourceKey,
    action: z.enum(["remove", "learn"]),
    mutationId,
  }).strict(),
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

  let result: Awaited<ReturnType<typeof addCloudInventoryCardAction>> | Awaited<ReturnType<typeof addCloudInventoryCardsAction>> | Awaited<ReturnType<typeof removeCardWithGemAction>>;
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
    case "gem_card_action":
      result = parsed.data.action === "remove"
        ? await removeCardWithGemAction(parsed.data.sourceKey)
        : await markCardLearnedWithGemAction(parsed.data.sourceKey);
      break;
    case "practice":
      result = await recordCloudPracticeAttemptAction(parsed.data);
      break;
  }

  if (parsed.data.operation === "gem_card_action") {
    const gemResult = result as Awaited<ReturnType<typeof removeCardWithGemAction>>;
    if (!gemResult.success) {
      return responseJson({ status: "error", message: gemResult.error ?? "gem_action_failed", errorCode: gemResult.error ?? "gem_action_failed" }, 409);
    }
    if (request.headers.get("X-FoxiesDeck-Client") === "android-vite") {
      return responseJson({ status: "success", balances: gemResult.balances });
    }
    try {
      return responseJson({ status: "success", balances: gemResult.balances, bootstrap: await buildNativeEntryBootstrap() });
    } catch {
      return responseJson({ status: "error", errorCode: "bootstrap_unavailable" }, 503);
    }
  }

  const cloudResult = result as Awaited<ReturnType<typeof addCloudInventoryCardAction>>;
  if (cloudResult.status === "error") {
    return responseJson({ status: "error", message: cloudResult.message, errorCode: cloudResult.errorCode }, 409);
  }

  if (request.headers.get("X-FoxiesDeck-Client") === "android-vite") {
    return responseJson({ status: "success", data: cloudResult.data });
  }

  try {
    return responseJson({ status: "success", bootstrap: await buildNativeEntryBootstrap() });
  } catch {
    return responseJson({ status: "error", errorCode: "bootstrap_unavailable" }, 503);
  }
}
