import { NextResponse } from "next/server";
import { z } from "zod";

import { convertGemToPointsAction } from "@/features/gems/gem-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  type: z.enum(["blue", "green", "purple"]),
  idempotencyKey: z.string().regex(/^native-[a-zA-Z0-9-]{8,80}$/),
}).strict();

function responseJson(body: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return responseJson({ status: "error", errorCode: "invalid_request" }, 400);

  const result = await convertGemToPointsAction(parsed.data.type, parsed.data.idempotencyKey);
  if (!result.success) return responseJson({ status: "error", errorCode: result.error ?? "conversion_failed" }, 409);

  return responseJson({
    status: "success",
    points: result.points ?? 0,
    balances: result.balances,
    gemPoints: result.gemPoints ?? 0,
  });
}
