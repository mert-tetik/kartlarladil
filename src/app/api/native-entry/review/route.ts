import { NextResponse } from "next/server";
import { getCurrentAuthUser } from "@/features/auth/auth-session";
import { getExistingReview } from "@/features/reviews/review-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const user = await getCurrentAuthUser();
  if (!user) {
    return NextResponse.json({ status: "error", errorCode: "auth_required" }, { status: 401 });
  }

  const response = NextResponse.json({ status: "success", review: await getExistingReview(user.id) });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}
