import { requestNativeApi } from "./http";

async function mutateCard(sourceKey: string, action: "learn" | "remove") {
  try {
    const { response, data } = await requestNativeApi<Record<string, any>>("/api/native-entry/mutate", {
      method: "POST",
      body: JSON.stringify({ operation: "gem_card_action", sourceKey, action }),
    });
    if (!response.ok || data.status !== "success") {
      return { success: false, error: data.errorCode ?? "gem_action_failed" };
    }
    const snapshot = data.bootstrap as Record<string, any> | undefined;
    return {
      success: true,
      balances: snapshot ? {
        blue: snapshot.blueGems ?? 0,
        green: snapshot.greenGems ?? 0,
        purple: snapshot.purpleGems ?? 0,
      } : data.balances,
    };
  } catch {
    return { success: false, error: "gem_action_failed" };
  }
}

export const removeCardWithGemAction = (sourceKey: string) => mutateCard(sourceKey, "remove");
export const markCardLearnedWithGemAction = (sourceKey: string) => mutateCard(sourceKey, "learn");

export async function convertGemToPointsAction(type: "blue" | "green" | "purple", idempotencyKey: string) {
  try {
    const { response, data } = await requestNativeApi<Record<string, any>>("/api/native-entry/gem-convert", {
      method: "POST",
      body: JSON.stringify({ type, idempotencyKey: `native-${idempotencyKey.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 60)}` }),
    });
    return response.ok
      ? { success: true, points: Number(data.points ?? 0), balances: data.balances, gemPoints: Number(data.gemPoints ?? 0) }
      : { success: false, error: String(data.errorCode ?? "conversion_failed") };
  } catch {
    return { success: false, error: "conversion_failed" };
  }
}

export const awardProgressGemRewardAction = async () => ({ success: false, error: "poc_read_only" });
export const awardChestGemRewardAction = async () => ({ success: false, error: "poc_read_only" });
export const spendGemAction = async () => ({ success: false, error: "poc_read_only" });
