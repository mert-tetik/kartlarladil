import { NextResponse } from "next/server";
import { z } from "zod";
import { isLanguageCode } from "@/data/languages";
import { checkOfflineDraftBatchCardLimitAction } from "@/features/inventory/cloud-actions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const schema = z.object({
  languages: z.array(z.string()).min(1).max(500),
}).strict();

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !parsed.data.languages.every(isLanguageCode)) {
    return NextResponse.json({ status: "error", errorCode: "invalid_request" }, { status: 400 });
  }

  const result = await checkOfflineDraftBatchCardLimitAction({ languages: parsed.data.languages });
  const response = NextResponse.json(result, {
    status: result.status === "success" ? 200 : 409,
  });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}
