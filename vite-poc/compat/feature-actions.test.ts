import { afterEach, describe, expect, it, vi } from "vitest";
import { addGamePointsAction } from "./game-actions";
import { awardProgressGemRewardAction, spendGemAction } from "./gem-actions";
import { awardQuizResultPoints } from "./quiz-actions";
import { submitReviewAction } from "./review-actions";
import { getUserEntitlementsAction, syncGooglePlayPurchasesAction, verifyGooglePlayPurchaseAction } from "./subscription-actions";

describe("Vite feature action adapters", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends quiz, game, gem, and review mutations only to the versioned API", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ success: true, status: "success", message: "submitted" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await awardQuizResultPoints("session-1", 4, 20);
    await addGamePointsAction(3);
    await awardProgressGemRewardAction({ source: "game-level", claimKey: "game-level:memory:3:abc", level: 3 });
    await spendGemAction("green", 1, "reroll-question");
    await submitReviewAction(5, "Great");

    expect(fetchMock).toHaveBeenCalledTimes(5);
    for (const [url] of fetchMock.mock.calls) {
      expect(url).toBe("/api/mobile/v1/rewards");
    }

    const gameRewardRequest = fetchMock.mock.calls[1]?.[1];
    expect(gameRewardRequest?.method).toBe("POST");
    expect(gameRewardRequest?.credentials).toBe("same-origin");
    expect(new Headers(gameRewardRequest?.headers).get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(JSON.parse(String(gameRewardRequest?.body))).toEqual({ operation: "game_points", level: 3 });
  });

  it("loads actual entitlement data and delegates purchase verify/restore calls", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const pathname = String(url);
      if (pathname.endsWith("/purchase")) {
        return new Response(JSON.stringify({ status: "success", message: "", data: { effectivePlan: "pro" } }), { status: 200 });
      }
      if (pathname.endsWith("/subscription")) {
        return new Response(JSON.stringify({ status: "success", message: "", data: { effectivePlan: "pro" } }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(getUserEntitlementsAction()).resolves.toMatchObject({ status: "success", data: { effectivePlan: "pro" } });
    await expect(verifyGooglePlayPurchaseAction("opaque-token", "pro_monthly")).resolves.toMatchObject({ status: "success" });
    await expect(syncGooglePlayPurchasesAction([{ purchaseToken: "opaque-token", productId: "pro_monthly" }]))
      .resolves.toMatchObject({ status: "success" });

    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "/api/mobile/v1/subscription",
      "/api/mobile/v1/purchase",
      "/api/mobile/v1/subscription",
    ]);
  });
});
