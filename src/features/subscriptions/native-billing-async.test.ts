import { afterEach, describe, expect, it, vi } from "vitest";
import { requestNativeBillingAsync } from "./native-billing-async";

describe("requestNativeBillingAsync", () => {
  function createChannel() {
    const listeners = new Set<(event: MessageEvent<string>) => void>();
    const bridge = {
      postMessage: vi.fn((serialized: string) => {
        const request = JSON.parse(serialized) as { id: string; action: string; itemId: string };
        const response = JSON.stringify({ status: "success", itemId: request.itemId });
        listeners.forEach((listener) => listener(new MessageEvent("message", {
          data: JSON.stringify({ id: request.id, response }),
        })));
      }),
      addEventListener: vi.fn((type: "message", listener: (event: MessageEvent<string>) => void) => {
        if (type === "message") listeners.add(listener);
      }),
      removeEventListener: vi.fn((type: "message", listener: (event: MessageEvent<string>) => void) => {
        if (type === "message") listeners.delete(listener);
      }),
      onmessage: null as ((event: MessageEvent<string>) => void) | null,
      dispatchMessage(event: MessageEvent<string>) {
        listeners.forEach((listener) => listener(event));
      },
    };
    return bridge;
  }

  afterEach(() => {
    vi.useRealTimers();
    delete window.FoxiesDeckNativeBillingAsync;
  });

  it("posts the request through the origin-scoped message channel", async () => {
    const response = JSON.stringify({ status: "success", itemId: "pro_monthly" });
    const bridge = createChannel();
    bridge.postMessage.mockImplementation((serialized) => {
      const request = JSON.parse(serialized) as { id: string; itemId: string };
      bridge.dispatchMessage(new MessageEvent("message", {
        data: JSON.stringify({ id: request.id, response }),
      }));
    });
    window.FoxiesDeckNativeBillingAsync = bridge;

    await expect(requestNativeBillingAsync("purchase", { itemId: "pro_monthly" }, 1_000))
      .resolves.toBe(response);

    expect(bridge.postMessage).toHaveBeenCalledOnce();
    expect(JSON.parse(bridge.postMessage.mock.calls[0][0])).toMatchObject({
      action: "purchase",
      itemId: "pro_monthly",
    });
    expect(bridge.addEventListener).toHaveBeenCalledTimes(1);
    expect(bridge.addEventListener).toHaveBeenCalledWith("message", expect.any(Function));
  });

  it("ignores unknown replies and rejects after the operation timeout", async () => {
    vi.useFakeTimers();
    const bridge = createChannel();
    bridge.postMessage.mockImplementation(() => undefined);
    window.FoxiesDeckNativeBillingAsync = bridge;

    const request = requestNativeBillingAsync("listPurchases", {}, 50);
    bridge.dispatchMessage(new MessageEvent("message", {
      data: JSON.stringify({ id: "not-a-pending-request", response: "[]" }),
    }));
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

  it("retains the onmessage-only receiver for older bridge mocks", async () => {
    const response = JSON.stringify({ status: "success", itemId: "pro_monthly" });
    const bridge = {
      postMessage: vi.fn((serialized: string) => {
        const request = JSON.parse(serialized) as { id: string };
        bridge.onmessage?.(new MessageEvent("message", {
          data: JSON.stringify({ id: request.id, response }),
        }));
      }),
      onmessage: null as ((event: MessageEvent<string>) => void) | null,
    };
    window.FoxiesDeckNativeBillingAsync = bridge;
    await expect(requestNativeBillingAsync("listPurchases", {}, 1_000)).resolves.toBe(response);
  });

  it("rejects when the secure native message channel is not available", async () => {
    await expect(requestNativeBillingAsync("listPurchases", {}, 1_000))
      .rejects.toThrow("Native Google Play Billing is unavailable.");
  });
});
