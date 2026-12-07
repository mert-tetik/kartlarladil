import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hasNativeCapability,
  installNativeCapabilityBridge,
  notifyNativeCapability,
  requestNativeCapability,
} from "@/lib/native-capability-bridge";

function installChannel() {
  const listeners = new Set<(event: MessageEvent<string>) => void>();
  const channel = {
    postMessage: vi.fn(),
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
  window.FoxiesDeckNativeApp = channel;
  return channel;
}

afterEach(() => {
  delete window.FoxiesDeckNativeApp;
  delete window.FoxiesDeckNativeLoading;
  vi.restoreAllMocks();
});

describe("native capability message bridge", () => {
  it("installs a single receiver and sends a typed capability envelope", () => {
    const channel = installChannel();

    expect(installNativeCapabilityBridge()).toBe(true);
    expect(installNativeCapabilityBridge()).toBe(true);
    expect(notifyNativeCapability("loading", "setLocalDataReady")).toBe(true);
    expect(channel.postMessage).toHaveBeenCalledTimes(1);
    expect(JSON.parse(channel.postMessage.mock.calls[0][0])).toMatchObject({
      capability: "loading",
      method: "setLocalDataReady",
      args: [],
    });
    expect(channel.addEventListener).toHaveBeenCalledTimes(1);
    expect(channel.addEventListener).toHaveBeenCalledWith("message", expect.any(Function));
    expect(channel.onmessage).toBeNull();
  });

  it("resolves only the request matching the native reply id", async () => {
    const channel = installChannel();
    const response = requestNativeCapability<string>("loading", "getPerformanceDeviceInfo");
    const request = JSON.parse(channel.postMessage.mock.calls[0][0]) as { id: string };

    channel.dispatchMessage(new MessageEvent("message", {
      data: JSON.stringify({ id: "unrelated-request", result: "ignored" }),
    }));
    channel.dispatchMessage(new MessageEvent("message", {
      data: JSON.stringify({ id: request.id, result: "device-info" }),
    }));

    await expect(response).resolves.toBe("device-info");
  });

  it("rejects native error envelopes", async () => {
    const channel = installChannel();
    const response = requestNativeCapability("entry", "openGoogleAuthUrl", "https://accounts.google.com/");
    const request = JSON.parse(channel.postMessage.mock.calls[0][0]) as { id: string };
    channel.dispatchMessage(new MessageEvent("message", {
      data: JSON.stringify({ id: request.id, error: "request rejected" }),
    }));

    await expect(response).rejects.toThrow("request rejected");
  });

  it("keeps legacy shell calls working without weakening the async Vite channel", () => {
    const setReady = vi.fn();
    Object.defineProperty(window, "FoxiesDeckNativeLoading", {
      configurable: true,
      value: { setBootstrapReady: setReady },
    });

    expect(hasNativeCapability("loading")).toBe(true);
    expect(notifyNativeCapability("loading", "setBootstrapReady")).toBe(true);
    expect(setReady).toHaveBeenCalledOnce();
  });

  it("reports the capability unavailable in an ordinary browser", async () => {
    expect(hasNativeCapability("entry")).toBe(false);
    expect(notifyNativeCapability("entry", "reportWebBridgeReady")).toBe(false);
    await expect(requestNativeCapability("entry", "reportWebBridgeReady"))
      .rejects.toThrow("Native entry capability is unavailable.");
  });

  it("retains the onmessage-only receiver for older bridge mocks", async () => {
    const legacyChannel = { postMessage: vi.fn(), onmessage: null as ((event: MessageEvent<string>) => void) | null };
    window.FoxiesDeckNativeApp = legacyChannel;
    const response = requestNativeCapability<string>("loading", "getPerformanceDeviceInfo");
    const request = JSON.parse(legacyChannel.postMessage.mock.calls[0][0]) as { id: string };
    legacyChannel.onmessage?.(new MessageEvent("message", {
      data: JSON.stringify({ id: request.id, result: "legacy-response" }),
    }));
    await expect(response).resolves.toBe("legacy-response");
  });
});
