import { afterEach, describe, expect, it, vi } from "vitest";
import { requestNativeBillingAsync } from "./native-billing-async";

describe("requestNativeBillingAsync", () => {
  afterEach(() => {
    vi.useRealTimers();
    delete window.FoxiesDeckNativeBillingAsync;
  });

  it("posts the request through the origin-scoped message channel", async () => {
    const response = JSON.stringify({ status: "success", itemId: "pro_monthly" });
    const bridge = {
      postMessage: vi.fn((serialized: string) => {
        const request = JSON.parse(serialized) as { id: string; action: string; itemId: string };
        bridge.onmessage?.({
          data: JSON.stringify({ id: request.id, response }),
        } as MessageEvent<string>);
      }),
      onmessage: null as ((event: MessageEvent<string>) => void) | null,
    };
    window.FoxiesDeckNativeBillingAsync = bridge;

    await expect(requestNativeBillingAsync("purchase", { itemId: "pro_monthly" }, 1_000))
      .resolves.toBe(response);

    expect(bridge.postMessage).toHaveBeenCalledOnce();
    expect(JSON.parse(bridge.postMessage.mock.calls[0][0])).toMatchObject({
      action: "purchase",
      itemId: "pro_monthly",
    });
  });

  it("ignores unknown replies and rejects after the operation timeout", async () => {
    vi.useFakeTimers();
    const bridge = {
      postMessage: vi.fn(),
      onmessage: null as ((event: MessageEvent<string>) => void) | null,
    };
    window.FoxiesDeckNativeBillingAsync = bridge;

    const request = requestNativeBillingAsync("listPurchases", {}, 50);
    bridge.onmessage?.({
      data: JSON.stringify({ id: "not-a-pending-request", response: "[]" }),
    } as MessageEvent<string>);
    const rejection = expect(request).rejects.toThrow("Google Play Billing request timed out.");

    await vi.advanceTimersByTimeAsync(50);
    await rejection;
  });

  it("rejects when the native message channel throws before accepting a request", async () => {
    window.FoxiesDeckNativeBillingAsync = {
      postMessage: () => { throw new Error("bridge unavailable"); },
      onmessage: null,
    };

    await expect(requestNativeBillingAsync("listPurchases", {}, 1_000))
      .rejects.toThrow("bridge unavailable");
  });

  it("rejects when the secure native message channel is not available", async () => {
    await expect(requestNativeBillingAsync("listPurchases", {}, 1_000))
      .rejects.toThrow("Native Google Play Billing is unavailable.");
  });
});
