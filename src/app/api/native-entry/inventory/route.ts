import { NextResponse } from "next/server";
import { z } from "zod";
import {
  listCloudInventoryAction,
  migrateLocalInventoryToCloudAction,
  resetCloudInventoryAction,
} from "@/features/inventory/cloud-actions";
import type { InventoryCard } from "@/types/domain";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const inventoryCardSchema = z.object({
  cardId: z.string().trim().min(1).max(240),
  status: z.enum(["active", "learned"]),
  correctCount: z.number().int().min(0).max(10_000),
  addedAt: z.string().min(1).max(64),
  learnedAt: z.string().max(64).nullable().optional(),
}).strict().transform(({ learnedAt, ...card }) => ({
  ...card,
  ...(learnedAt ? { learnedAt } : {}),
}));

const requestSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("reset") }).strict(),
  z.object({
    operation: z.literal("migrate"),
    cards: z.array(inventoryCardSchema).max(2_000),
  }).strict(),
]);

function actionResponse(result: Awaited<ReturnType<typeof listCloudInventoryAction>>) {
  const status = result.status === "success"
    ? 200
    : 409;
  const response = NextResponse.json(result, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function GET() {
  return actionResponse(await listCloudInventoryAction());
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 2_000_000) {
    return NextResponse.json({ status: "error", errorCode: "request_too_large" }, { status: 413 });
  }

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ status: "error", errorCode: "invalid_request" }, { status: 400 });
  }

  const result = parsed.data.operation === "reset"
    ? await resetCloudInventoryAction()
    : await migrateLocalInventoryToCloudAction(parsed.data.cards as InventoryCard[]);
  return actionResponse(result);
}
