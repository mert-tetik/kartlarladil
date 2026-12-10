import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("native bridge channel isolation", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    Reflect.deleteProperty(window, "FoxiesDeckNativeApp");
    Reflect.deleteProperty(window, "FoxiesDeckNativeBillingAsync");
  });

  it("keeps captured channels usable while removing their iframe-readable window globals", async () => {
    const { captureNativeBridgeChannels, getNativeBillingChannel, getNativeCapabilityChannel } = await import("@/lib/native-bridge-channels");
    const capability = { postMessage: () => undefined };
    const billing = { postMessage: () => undefined };
    window.FoxiesDeckNativeApp = capability;
    window.FoxiesDeckNativeBillingAsync = billing;

    expect(captureNativeBridgeChannels()).toBe(true);
    expect("FoxiesDeckNativeApp" in window).toBe(false);
    expect("FoxiesDeckNativeBillingAsync" in window).toBe(false);
    expect(getNativeCapabilityChannel()).toBe(capability);
    expect(getNativeBillingChannel()).toBe(billing);
  });

  it("fails closed if a privileged bridge global cannot be hidden", async () => {
    const { captureNativeBridgeChannels, getNativeBillingChannel, getNativeCapabilityChannel } = await import("@/lib/native-bridge-channels");
    Object.defineProperty(window, "FoxiesDeckNativeApp", {
      configurable: false,
      value: { postMessage: () => undefined },
    });
    Object.defineProperty(window, "FoxiesDeckNativeBillingAsync", {
      configurable: false,
      value: { postMessage: () => undefined },
    });

    expect(captureNativeBridgeChannels()).toBe(false);
    expect(getNativeCapabilityChannel()).toBeNull();
    expect(getNativeBillingChannel()).toBeNull();
  });
});
