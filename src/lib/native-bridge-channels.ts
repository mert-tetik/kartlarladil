"use client";

export interface NativeBridgeMessageChannel {
  postMessage(message: string): void;
  addEventListener?: (type: "message", listener: (event: MessageEvent<string>) => void) => void;
  removeEventListener?: (type: "message", listener: (event: MessageEvent<string>) => void) => void;
  onmessage?: ((event: MessageEvent<string>) => void) | null;
}

type BridgeWindow = Window & {
  FoxiesDeckNativeApp?: NativeBridgeMessageChannel;
  FoxiesDeckNativeBillingAsync?: NativeBridgeMessageChannel;
};

type CaptureState = "not-captured" | "ready" | "unsafe";

let captureState: CaptureState = "not-captured";
let nativeCapabilityChannel: NativeBridgeMessageChannel | null = null;
let nativeBillingChannel: NativeBridgeMessageChannel | null = null;

function hideWindowBridgeProperty(target: BridgeWindow, property: "FoxiesDeckNativeApp" | "FoxiesDeckNativeBillingAsync") {
  if (!(property in target)) return true;
  return Reflect.deleteProperty(target, property) && !(property in target);
}

/**
 * Capture AndroidX's injected channels in this module scope, then remove their
 * window globals before React mounts. Same-origin child frames can otherwise
 * call `parent.FoxiesDeckNativeApp` and make a parent-owned call appear to the
 * native sender check as a main-frame request.
 */
export function captureNativeBridgeChannels(): boolean {
  if (typeof window === "undefined") return true;
  if (captureState !== "not-captured") return captureState === "ready";

  const target = window as BridgeWindow;
  const capability = target.FoxiesDeckNativeApp ?? null;
  const billing = target.FoxiesDeckNativeBillingAsync ?? null;
  const capabilityHidden = hideWindowBridgeProperty(target, "FoxiesDeckNativeApp");
  const billingHidden = hideWindowBridgeProperty(target, "FoxiesDeckNativeBillingAsync");

  if (!capabilityHidden || !billingHidden) {
    captureState = "unsafe";
    return false;
  }

  nativeCapabilityChannel = capability;
  nativeBillingChannel = billing;
  captureState = "ready";
  return true;
}

export function getNativeCapabilityChannel(): NativeBridgeMessageChannel | null {
  if (captureState === "ready") return nativeCapabilityChannel;
  if (captureState === "unsafe") return null;
  if (typeof window === "undefined") return null;
  return (window as BridgeWindow).FoxiesDeckNativeApp ?? null;
}

export function getNativeBillingChannel(): NativeBridgeMessageChannel | null {
  if (captureState === "ready") return nativeBillingChannel;
  if (captureState === "unsafe") return null;
  if (typeof window === "undefined") return null;
  return (window as BridgeWindow).FoxiesDeckNativeBillingAsync ?? null;
}
