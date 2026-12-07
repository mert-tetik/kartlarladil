export type NativeCapability = "entry" | "loading" | "speech" | "vibration";

interface NativeCapabilityChannel {
  postMessage(message: string): void;
  addEventListener?: (type: "message", listener: (event: MessageEvent<string>) => void) => void;
  removeEventListener?: (type: "message", listener: (event: MessageEvent<string>) => void) => void;
  onmessage?: ((event: MessageEvent<string>) => void) | null;
}

interface NativeCapabilityResponse {
  id?: string;
  result?: unknown;
  error?: string;
}

declare global {
  interface Window {
    FoxiesDeckNativeApp?: NativeCapabilityChannel;
    FoxiesDeckNativeVibration?: {
      vibrate(serializedPattern: string): boolean | void;
      cancel?(): void;
    };
  }
}

const LEGACY_BRIDGE_BY_CAPABILITY: Record<NativeCapability, string> = {
  entry: "FoxiesDeckNativeEntry",
  loading: "FoxiesDeckNativeLoading",
  speech: "FoxiesDeckNativeSpeech",
  vibration: "FoxiesDeckNativeVibration",
};
const pendingRequests = new Map<string, {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeout: number;
}>();
let requestSequence = 0;
let installedChannel: NativeCapabilityChannel | null = null;

function getChannel() {
  return typeof window === "undefined" ? null : window.FoxiesDeckNativeApp ?? null;
}

function getLegacyBridge(capability: NativeCapability) {
  if (typeof window === "undefined") return undefined;
  const bridges = window as unknown as Record<string, unknown>;
  return bridges[LEGACY_BRIDGE_BY_CAPABILITY[capability]] as
    | Record<string, (...args: unknown[]) => unknown>
    | undefined;
}

function createRequestId() {
  requestSequence += 1;
  return `fd-${Date.now().toString(36)}-${requestSequence.toString(36)}`;
}

function handleChannelMessage(event: MessageEvent<string>) {
  if (typeof event.data !== "string" || event.data.length > 64 * 1024) return;

  let response: NativeCapabilityResponse;
  try {
    response = JSON.parse(event.data) as NativeCapabilityResponse;
  } catch {
    return;
  }

  if (typeof response.id !== "string") return;
  const pending = pendingRequests.get(response.id);
  if (!pending) return;

  pendingRequests.delete(response.id);
  window.clearTimeout(pending.timeout);
  if (typeof response.error === "string") pending.reject(new Error(response.error));
  else pending.resolve(response.result);
}

/** Attach the async message receiver once, before the Vite app starts rendering. */
export function installNativeCapabilityBridge(): boolean {
  const channel = getChannel();
  if (!channel) return false;
  if (installedChannel === channel) return true;

  if (typeof channel.addEventListener === "function") {
    channel.addEventListener("message", handleChannelMessage);
  } else if ("onmessage" in channel) {
    channel.onmessage = handleChannelMessage;
  } else {
    return false;
  }

  installedChannel = channel;
  return true;
}

export function hasNativeCapability(capability: NativeCapability): boolean {
  return getChannel() !== null || getLegacyBridge(capability) !== undefined;
}

/** True only for the pre-WebMessageListener JavaScript-interface bridge. */
export function hasLegacyNativeCapability(capability: NativeCapability): boolean {
  return getLegacyBridge(capability) !== undefined;
}

function postRequest(capability: NativeCapability, method: string, args: unknown[], id: string) {
  const channel = getChannel();
  if (!channel) return false;

  installNativeCapabilityBridge();
  try {
    channel.postMessage(JSON.stringify({ id, capability, method, args }));
    return true;
  } catch {
    return false;
  }
}

/** Send an allowlisted native command without holding up the UI flow. */
export function notifyNativeCapability(
  capability: NativeCapability,
  method: string,
  ...args: unknown[]
): boolean {
  const id = createRequestId();
  if (getChannel()) return postRequest(capability, method, args, id);

  const bridge = getLegacyBridge(capability);
  const callback = bridge?.[method];
  if (typeof callback !== "function") return false;

  try {
    return callback.apply(bridge, args) !== false;
  } catch {
    return false;
  }
}

/** Request a value from the native shell; old installed shells remain supported. */
export function requestNativeCapability<T>(
  capability: NativeCapability,
  method: string,
  ...args: unknown[]
): Promise<T> {
  const channel = getChannel();
  if (!channel) {
    const bridge = getLegacyBridge(capability);
    const callback = bridge?.[method];
    if (typeof callback !== "function") {
      return Promise.reject(new Error(`Native ${capability} capability is unavailable.`));
    }

    try {
      return Promise.resolve(callback.apply(bridge, args) as T);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error("Native request failed."));
    }
  }

  return new Promise<T>((resolve, reject) => {
    if (!installNativeCapabilityBridge()) {
      reject(new Error("Native capability response listener is unavailable."));
      return;
    }

    const id = createRequestId();
    const timeout = window.setTimeout(() => {
      pendingRequests.delete(id);
      reject(new Error(`Native ${capability} request timed out.`));
    }, 10_000);
    pendingRequests.set(id, {
      resolve: (value) => resolve(value as T),
      reject,
      timeout,
    });

    if (!postRequest(capability, method, args, id)) {
      pendingRequests.delete(id);
      window.clearTimeout(timeout);
      reject(new Error(`Native ${capability} request could not be sent.`));
    }
  });
}
