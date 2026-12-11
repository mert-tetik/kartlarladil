import type { UserEntitlements } from "@/types/domain";
import { requestNativeApi } from "./http";

interface EntitlementsActionResult {
  status: "success" | "error" | "inactive";
  message: string;
  data?: UserEntitlements;
}

interface CustomerPortalActionResult {
  status: "idle" | "success" | "error";
  message: string;
  customerPortalUrl?: string;
}

export async function getUserEntitlementsAction(): Promise<EntitlementsActionResult> {
  try {
    const { response, data } = await requestNativeApi<EntitlementsActionResult>("/api/native-entry/subscription");
    return response.ok ? data : { status: "error", message: data.message ?? "Unable to load subscription details." };
  } catch {
    return { status: "error", message: "Unable to load subscription details." };
  }
}

export async function createCustomerPortalAction(
  _state: CustomerPortalActionResult,
  _formData?: FormData,
): Promise<CustomerPortalActionResult> {
  void _state;
  void _formData;
  try {
    const { response, data } = await requestNativeApi<CustomerPortalActionResult>("/api/native-entry/subscription", {
      method: "POST",
      body: JSON.stringify({ operation: "portal" }),
    });
    return response.ok ? data : { status: "error", message: data.message ?? "Subscription management is unavailable." };
  } catch {
    return { status: "error", message: "Subscription management is unavailable." };
  }
}

export async function verifyGooglePlayPurchaseAction(
  purchaseToken: string,
  productId: string,
): Promise<EntitlementsActionResult> {
  try {
    const { data } = await requestNativeApi<EntitlementsActionResult>("/api/native-entry/purchase", {
      method: "POST",
      body: JSON.stringify({ purchaseToken, productId }),
    });
    return data;
  } catch {
    return { status: "error", message: "Unable to verify the Google Play purchase." };
  }
}

export async function syncGooglePlayPurchasesAction(
  purchases: Array<{ purchaseToken: string; productId: string }>,
): Promise<EntitlementsActionResult> {
  try {
    const { response, data } = await requestNativeApi<EntitlementsActionResult>("/api/native-entry/subscription", {
      method: "POST",
      body: JSON.stringify({ operation: "sync", purchases }),
    });
    return response.ok || data.status === "inactive"
      ? data
      : { status: "error", message: data.message ?? "Unable to restore purchases." };
  } catch {
    return { status: "error", message: "Unable to restore purchases." };
  }
}
