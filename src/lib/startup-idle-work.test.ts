import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isNativeStartupReady,
  markNativeStartupReady,
  scheduleAfterStartupIdle,
} from "@/lib/startup-idle-work";

describe("startup idle work", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    delete (window as Window & { __foxiesdeckNativeStartupReady?: boolean }).__foxiesdeckNativeStartupReady;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits for the native startup signal before scheduling work", () => {
    const work = vi.fn();
    const cancel = scheduleAfterStartupIdle(work, {
      waitForNativeStartup: true,
      nativeStartupTimeoutMs: 5_000,
    });

    vi.advanceTimersByTime(1_000);
    expect(work).not.toHaveBeenCalled();

    markNativeStartupReady();
    vi.runOnlyPendingTimers();
    expect(work).toHaveBeenCalledOnce();
    expect(isNativeStartupReady()).toBe(true);

    cancel();
  });

  it("uses the timeout fallback and can be cancelled safely", () => {
    const work = vi.fn();
    const cancel = scheduleAfterStartupIdle(work, {
      waitForNativeStartup: true,
      nativeStartupTimeoutMs: 2_000,
    });

    vi.advanceTimersByTime(1_999);
    expect(work).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    vi.runOnlyPendingTimers();
    expect(work).toHaveBeenCalledOnce();

    const cancelledWork = vi.fn();
    const cancelSecond = scheduleAfterStartupIdle(cancelledWork);
    cancelSecond();
    vi.runOnlyPendingTimers();
    expect(cancelledWork).not.toHaveBeenCalled();

    cancel();
  });

  it("swallows synchronous failures from non-critical work", () => {
    expect(() => {
      scheduleAfterStartupIdle(() => {
        throw new Error("cache failure");
      });
      vi.runOnlyPendingTimers();
    }).not.toThrow();
  });
});
