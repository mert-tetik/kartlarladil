import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const mocks = vi.hoisted(() => ({
  createCustomerPortalAction: vi.fn(),
  getUserEntitlementsAction: vi.fn(),
  syncGooglePlayPurchasesAction: vi.fn(),
}));

vi.mock("@/features/subscriptions/subscription-actions", () => mocks);

function request(body: unknown) {
  return new Request("https://www.foxiesdeck.com/api/native-entry/subscription", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("native subscription API", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reads verified entitlements through the existing server action with private caching", async () => {
    mocks.getUserEntitlementsAction.mockResolvedValue({ status: "success", message: "", data: { effectivePlan: "pro" } });
    const response = await GET();

    expect(mocks.getUserEntitlementsAction).toHaveBeenCalledOnce();
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    await expect(response.json()).resolves.toMatchObject({ data: { effectivePlan: "pro" } });
  });

  it("validates and delegates purchase restore without trusting a supplied user id", async () => {
    mocks.syncGooglePlayPurchasesAction.mockResolvedValue({ status: "success", message: "" });
    const response = await POST(request({
      operation: "sync",
      purchases: [{ purchaseToken: "opaque-token", productId: "pro_monthly" }],
    }));

    expect(mocks.syncGooglePlayPurchasesAction).toHaveBeenCalledWith([
      { purchaseToken: "opaque-token", productId: "pro_monthly" },
    ]);
    expect(response.status).toBe(200);

    const rejected = await POST(request({ operation: "sync", purchases: [], userId: "attacker" }));
    expect(rejected.status).toBe(400);
    expect(mocks.syncGooglePlayPurchasesAction).toHaveBeenCalledOnce();
  });
});
