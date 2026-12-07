import { afterEach, describe, expect, it, vi } from "vitest";
import { requestNativeBillingAsync } from "./native-billing-async";

describe("requestNativeBillingAsync", () => {
  afterEach(() => {
    vi.useRealTimers();
    delete window.FoxiesDeckNativeBillingAsyncResult;
  });

  it("registers the pending request before invoking the native bridge", async () => {
    const response = JSON.stringify({ status: "success", itemId: "pro_monthly" });
    const invoke = vi.fn((requestId: string) => {
      window.FoxiesDeckNativeBillingAsyncResult?.(requestId, response);
    });

    await expect(requestNativeBillingAsync(invoke, 1_000)).resolves.toBe(response);
    expect(invoke).toHaveBeenCalledOnce();
    expect(invoke.mock.calls[0][0]).toMatch(/^fd-billing-[a-z0-9-]+$/u);
  });

  it("ignores unknown callbacks and rejects after the operation timeout", async () => {
    vi.useFakeTimers();
    const request = requestNativeBillingAsync(() => undefined, 50);
    window.FoxiesDeckNativeBillingAsyncResult?.("not-a-pending-request", "[]");
    const rejection = expect(request).rejects.toThrow("Google Play Billing request timed out.");

    await vi.advanceTimersByTimeAsync(50);
    await rejection;
  });

  it("rejects when the native bridge throws before accepting the request", async () => {
    await expect(requestNativeBillingAsync(() => {
      throw new Error("bridge unavailable");
    }, 1_000)).rejects.toThrow("bridge unavailable");
  });
});
