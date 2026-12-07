"use client";

const pendingRequests = new Map<string, {
  resolve: (response: string) => void;
  reject: (error: Error) => void;
  timeoutId: number;
}>();

let requestSequence = 0;

export const NATIVE_BILLING_QUERY_TIMEOUT_MS = 25_000;
export const NATIVE_BILLING_PURCHASE_TIMEOUT_MS = 125_000;

/** Starts a native bridge request without blocking the WebView's JS thread. */
export function requestNativeBillingAsync(
  invoke: (requestId: string) => void,
  timeoutMs: number,
): Promise<string> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Native Google Play Billing is unavailable."));
  }

  window.FoxiesDeckNativeBillingAsyncResult = completeNativeBillingRequest;

  const requestId = createRequestId();
  return new Promise<string>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error("Google Play Billing request timed out."));
    }, timeoutMs);

    pendingRequests.set(requestId, { resolve, reject, timeoutId });

    try {
      invoke(requestId);
    } catch (error) {
      settleRequest(requestId, undefined, toError(error));
    }
  });
}

function completeNativeBillingRequest(requestId: string, response: string): void {
  if (typeof requestId !== "string" || typeof response !== "string") return;
  settleRequest(requestId, response);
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
