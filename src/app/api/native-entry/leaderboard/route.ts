import { NextResponse } from "next/server";

import { getCurrentAuthUser } from "@/features/auth/auth-session";
import { getLeaderboardPayload } from "@/features/leaderboard/leaderboard-service";
import { parseLeaderboardMode } from "@/features/leaderboard/leaderboard-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentAuthUser();
  if (!user) {
    return NextResponse.json({ errorCode: "auth_required" }, {
      status: 401,
      headers: { "Cache-Control": "no-store, private" },
    });
  }

  try {
    const mode = parseLeaderboardMode(new URL(request.url).searchParams.get("mode"));
    const payload = await getLeaderboardPayload(user.id, mode);
    const response = NextResponse.json(payload);
    response.headers.set("Cache-Control", "no-store, private");
    return response;
  } catch {
    return NextResponse.json({ errorCode: "leaderboard_unavailable" }, {
      status: 503,
      headers: { "Cache-Control": "no-store, private" },
    });
  }
}
