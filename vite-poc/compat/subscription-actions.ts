import { getNativeBootstrap } from "./http";

export async function getUserEntitlementsAction() {
  try {
    const { response, data } = await getNativeBootstrap();
    if (!response.ok || data.authenticated !== true) {
      return { status: "error", message: "Unable to load subscription details." };
    }
    const subscription = data.subscription as Record<string, unknown> | undefined;
    return {
      status: "success",
      message: "",
      data: {
        effectivePlan: subscription?.plan ?? "free",
        status: subscription?.status ?? "inactive",
        endsAt: subscription?.endsAt ?? null,
        provider: null,
        limits: { activeCards: 50, learnedCards: 50, aiPracticeDaily: 10, aiPracticeMonthly: 200 },
      },
    };
  } catch {
    return { status: "error", message: "Unable to load subscription details." };
  }
}

export async function createCustomerPortalAction() {
  return { status: "error", message: "Customer portal is disabled in the local Vite PoC." };
}

export async function verifyGooglePlayPurchaseAction() {
  return { status: "error", message: "Purchases are disabled in the local Vite PoC." };
}

export async function syncGooglePlayPurchasesAction() {
  return { status: "error", message: "Purchase sync is disabled in the local Vite PoC." };
}
