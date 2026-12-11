import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGooglePlayBilling } from "@/features/subscriptions/use-google-play-billing";

const mocks = vi.hoisted(() => ({
  verifyGooglePlayPurchaseAction: vi.fn(),
  syncGooglePlayPurchasesAction: vi.fn(),
  applyVerifiedEntitlements: vi.fn(),
  sendTwaAnalyticsEvent: vi.fn(),
  sendTwaSubscriptionPurchaseEvent: vi.fn(),
  trackAnalyticsEvent: vi.fn(),
}));

vi.mock("@/features/subscriptions/subscription-actions", () => ({
  verifyGooglePlayPurchaseAction: mocks.verifyGooglePlayPurchaseAction,
  syncGooglePlayPurchasesAction: mocks.syncGooglePlayPurchasesAction,
}));

vi.mock("@/features/subscriptions/subscription-client", () => ({
  useSubscription: () => ({
    applyVerifiedEntitlements: mocks.applyVerifiedEntitlements,
  }),
}));

vi.mock("@/lib/twa-analytics", () => ({
  sendTwaAnalyticsEvent: mocks.sendTwaAnalyticsEvent,
  sendTwaSubscriptionPurchaseEvent: mocks.sendTwaSubscriptionPurchaseEvent,
}));

vi.mock("@/lib/analytics-events", () => ({
  trackAnalyticsEvent: mocks.trackAnalyticsEvent,
}));

describe("useGooglePlayBilling Meta purchase telemetry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.FoxiesDeckNativeBilling = {
      getDetails: vi.fn(() => JSON.stringify([{
        itemId: "pro_yearly",
        title: "Pro yearly",
        price: { value: "90.00", currency: "USD" },
      }])),
      listPurchases: vi.fn(() => "[]"),
      purchase: vi.fn(() => JSON.stringify({
        status: "success",
        itemId: "pro_yearly",
        purchaseToken: "purchase-token-for-test",
      })),
    };
    const asyncBridge: NonNullable<Window["FoxiesDeckNativeBillingAsync"]> = {
      postMessage: vi.fn((serialized) => {
        const request = JSON.parse(serialized) as { id: string; action: string; itemIdsJson?: string; itemId?: string };
        let response: unknown = [];
        if (request.action === "getDetails") {
          const itemIds = JSON.parse(request.itemIdsJson ?? "[]") as string[];
          response = itemIds.map((itemId) => ({
            itemId,
            title: `${itemId} plan`,
            price: { value: "90.00", currency: "USD" },
          }));
        } else if (request.action === "purchase") {
          response = {
            status: "success",
            itemId: request.itemId,
            purchaseToken: "purchase-token-for-test",
          };
        }
        asyncBridge.onmessage?.({
          data: JSON.stringify({ id: request.id, response: JSON.stringify(response) }),
        } as MessageEvent<string>);
      }),
      onmessage: null,
    };
    window.FoxiesDeckNativeBillingAsync = asyncBridge;
    mocks.verifyGooglePlayPurchaseAction.mockResolvedValue({
      status: "success",
      data: { plan: "pro", effectivePlan: "pro" },
    });
  });

  afterEach(() => {
    delete window.FoxiesDeckNativeBilling;
    delete window.FoxiesDeckNativeBillingAsync;
  });

  it("emits the Meta purchase event only after native purchase verification succeeds", async () => {
    const { result } = renderHook(() => useGooglePlayBilling());

    await act(async () => {
      await result.current.purchase("pro_yearly", { source: "pricing" });
    });

    expect(mocks.verifyGooglePlayPurchaseAction).toHaveBeenCalledWith(
      "purchase-token-for-test",
      "pro_yearly",
    );
    expect(mocks.applyVerifiedEntitlements).toHaveBeenCalledOnce();
    expect(mocks.sendTwaSubscriptionPurchaseEvent).toHaveBeenCalledWith(
      "pro_yearly",
      { value: "90.00", currency: "USD" },
    );
    expect(mocks.trackAnalyticsEvent).toHaveBeenCalledWith(
      "subscription_purchase_started",
      { sku: "pro_yearly", plan: "pro", billing_cycle: "yearly", source: "pricing" },
    );
    expect(mocks.sendTwaAnalyticsEvent).toHaveBeenCalledWith(
      "fd_subscription_purchase_started",
      { params: { sku: "pro_yearly", plan: "pro", billing_cycle: "yearly", source: "pricing" } },
    );
    expect(mocks.trackAnalyticsEvent).toHaveBeenCalledWith(
      "subscription_purchase_succeeded",
      { sku: "pro_yearly", plan: "pro", billing_cycle: "yearly", source: "pricing", effective_plan: "pro" },
    );
    const actions = vi.mocked(window.FoxiesDeckNativeBillingAsync!.postMessage).mock.calls
      .map(([message]) => (JSON.parse(message) as { action: string }).action);
    expect(actions).toContain("getDetails");
    expect(actions).toContain("purchase");
    expect(window.FoxiesDeckNativeBilling?.purchase).not.toHaveBeenCalled();
  });

  it("does not emit a purchase event when verification fails", async () => {
    mocks.verifyGooglePlayPurchaseAction.mockResolvedValueOnce({
      status: "error",
      message: "verification failed",
    });
    const { result } = renderHook(() => useGooglePlayBilling());

    await expect(act(async () => {
      await result.current.purchase("pro_yearly");
    })).rejects.toThrow("verification failed");

    expect(mocks.sendTwaSubscriptionPurchaseEvent).not.toHaveBeenCalled();
    expect(mocks.trackAnalyticsEvent).toHaveBeenCalledWith(
      "subscription_purchase_failed",
      { sku: "pro_yearly", plan: "pro", billing_cycle: "yearly", error_code: "purchase_failed" },
    );
  });

  it("restores purchases through the async bridge before syncing server entitlements", async () => {
    const bridge = window.FoxiesDeckNativeBillingAsync!;
    bridge.postMessage = vi.fn((serialized) => {
      const request = JSON.parse(serialized) as { id: string; action: string };
      bridge.onmessage?.({
        data: JSON.stringify({
          id: request.id,
          response: JSON.stringify(request.action === "listPurchases" ? [{
            itemId: "pro_yearly",
            purchaseToken: "restore-token-for-test",
          }] : []),
        }),
      } as MessageEvent<string>);
    });
    mocks.syncGooglePlayPurchasesAction.mockResolvedValue({
      status: "success",
      data: { plan: "pro", effectivePlan: "pro" },
    });
    const { result } = renderHook(() => useGooglePlayBilling());

    await act(async () => {
      await result.current.restorePurchases({ source: "manual" });
    });

    expect(mocks.syncGooglePlayPurchasesAction).toHaveBeenCalledWith([{
      purchaseToken: "restore-token-for-test",
      productId: "pro_yearly",
    }]);
    expect(mocks.applyVerifiedEntitlements).toHaveBeenCalledOnce();
    expect(mocks.trackAnalyticsEvent).toHaveBeenCalledWith("subscription_restored", {
      source: "manual",
      had_purchases: true,
      effective_plan: "pro",
    });
  });

  it("retains the synchronous bridge fallback for older native shells", async () => {
    delete window.FoxiesDeckNativeBillingAsync;
    const { result } = renderHook(() => useGooglePlayBilling());

    await act(async () => {
      await result.current.purchase("pro_yearly");
    });

    expect(window.FoxiesDeckNativeBilling?.getDetails).toHaveBeenCalledOnce();
    expect(window.FoxiesDeckNativeBilling?.purchase).toHaveBeenCalledOnce();
  });
});
