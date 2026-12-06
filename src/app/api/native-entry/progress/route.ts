import { NextResponse } from "next/server";
import { getCloudProgressStatsAction } from "@/features/inventory/cloud-actions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const result = await getCloudProgressStatsAction();
  const response = NextResponse.json(result, {
    status: result.status === "success" ? 200 : 409,
  });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}
