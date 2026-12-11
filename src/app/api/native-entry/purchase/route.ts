import { NextResponse } from "next/server";
import { z } from "zod";

import { verifyGooglePlayPurchaseAction } from "@/features/subscriptions/subscription-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const purchaseSchema = z.object({
  purchaseToken: z.string().trim().min(1).max(8_000),
  productId: z.enum(["basic_monthly", "basic_yearly", "pro_monthly", "pro_yearly"]),
}).strict();

function responseJson(body: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function POST(request: Request) {
  const parsed = purchaseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return responseJson({ status: "error", errorCode: "invalid_request" }, 400);

  const result = await verifyGooglePlayPurchaseAction(
    parsed.data.purchaseToken,
    parsed.data.productId,
  );

  if (result.status === "success") {
    return responseJson({ status: "success", message: "", data: result.data });
  }

  return responseJson(
    {
      status: result.status,
      message: result.message,
      errorCode: result.status === "inactive" ? "purchase_not_active" : "purchase_verification_failed",
    },
    result.status === "inactive" ? 409 : 502,
  );
}
