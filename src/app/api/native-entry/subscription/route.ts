import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createCustomerPortalAction,
  getUserEntitlementsAction,
  syncGooglePlayPurchasesAction,
} from "@/features/subscriptions/subscription-actions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const purchasesSchema = z.array(z.object({
  purchaseToken: z.string().trim().min(1).max(8_000),
  productId: z.string().trim().min(1).max(200),
}).strict()).max(20);
const requestSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("portal") }).strict(),
  z.object({ operation: z.literal("sync"), purchases: purchasesSchema }).strict(),
]);

export async function GET() {
  const result = await getUserEntitlementsAction();
  const response = NextResponse.json(result, {
    status: result.status === "success" ? 200 : 401,
  });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ status: "error", errorCode: "invalid_request" }, { status: 400 });
  }

  const result = parsed.data.operation === "portal"
    ? await createCustomerPortalAction({ status: "idle", message: "" })
    : await syncGooglePlayPurchasesAction(parsed.data.purchases);
  const response = NextResponse.json(result, {
    status: result.status === "success" ? 200 : 409,
  });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}
