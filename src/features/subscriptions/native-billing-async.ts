"use client";

export type NativeBillingAction = "getDetails" | "listPurchases" | "purchase";
export type NativeBillingPayload = {
  itemIdsJson?: string;
  itemId?: string;
};

interface NativeBillingReply {
  id?: unknown;
  response?: unknown;
}

interface NativeBillingChannel {
  postMessage(message: string): void;
  addEventListener?: (type: "message", listener: (event: MessageEvent<string>) => void) => void;
  onmessage?: ((event: MessageEvent<string>) => void) | null;
}

const pendingRequests = new Map<string, {
  resolve: (response: string) => void;
  reject: (error: Error) => void;
  timeoutId: number;
}>();

let requestSequence = 0;
let installedBillingChannel: NativeBillingChannel | null = null;

export const NATIVE_BILLING_QUERY_TIMEOUT_MS = 25_000;
export const NATIVE_BILLING_PURCHASE_TIMEOUT_MS = 125_000;

/** Sends a request through the origin-scoped AndroidX WebMessageListener. */
export function requestNativeBillingAsync(
  action: NativeBillingAction,
  payload: NativeBillingPayload,
  timeoutMs: number,
): Promise<string> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Native Google Play Billing is unavailable."));
  }

  const bridge = window.FoxiesDeckNativeBillingAsync;
  if (!bridge || typeof bridge.postMessage !== "function") {
    return Promise.reject(new Error("Native Google Play Billing is unavailable."));
  }

  if (installedBillingChannel !== bridge) {
    if (typeof bridge.addEventListener === "function") {
      bridge.addEventListener("message", handleNativeBillingMessage);
    } else if ("onmessage" in bridge) {
      bridge.onmessage = handleNativeBillingMessage;
    } else {
      return Promise.reject(new Error("Native Google Play Billing response listener is unavailable."));
    }
    installedBillingChannel = bridge;
  }

  const requestId = createRequestId();

  return new Promise<string>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error("Google Play Billing request timed out."));
    }, timeoutMs);

    pendingRequests.set(requestId, { resolve, reject, timeoutId });

    try {
      bridge.postMessage(JSON.stringify({ id: requestId, action, ...payload }));
    } catch (error) {
      settleRequest(requestId, undefined, toError(error));
    }
  });
}

function handleNativeBillingMessage(event: MessageEvent<string>): void {
  if (typeof event?.data !== "string") return;

  let reply: NativeBillingReply;
  try {
    reply = JSON.parse(event.data) as NativeBillingReply;
  } catch {
    return;
  }

  if (typeof reply.id !== "string" || typeof reply.response !== "string") return;
  settleRequest(reply.id, reply.response);
}

function settleRequest(requestId: string, response?: string, error?: Error): void {
  const pending = pendingRequests.get(requestId);
  if (!pending) return;

  pendingRequests.delete(requestId);
  window.clearTimeout(pending.timeoutId);

  if (error) {
    pending.reject(error);
  } else if (response !== undefined) {
    pending.resolve(response);
  } else {
    pending.reject(new Error("Google Play Billing returned an empty response."));
  }
}

function createRequestId(): string {
  requestSequence += 1;
  const randomId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
  return `fd-billing-${Date.now().toString(36)}-${requestSequence.toString(36)}-${randomId}`;
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
