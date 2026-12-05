import { getNativeBootstrap, requestNativeApi } from "./http";

function mapBootstrapToPayload(bootstrap: Record<string, any>) {
  const cards = Array.isArray(bootstrap.cards) ? bootstrap.cards.map((card: Record<string, any>) => ({
    cardId: String(card.id ?? card.sourceKey ?? ""),
    status: card.status === "learned" ? "learned" : "active",
    correctCount: Number(card.correctCount ?? 0),
    addedAt: String(card.addedAt ?? ""),
    learnedAt: typeof card.learnedAt === "string" ? card.learnedAt : null,
    language: card.language,
    tier: card.tier,
    termKind: card.termKind,
  })) : [];
  return { cards, attempts: [] };
}

async function readCloudInventory() {
  const { response, data } = await getNativeBootstrap();
  if (!response.ok || data.authenticated !== true) {
    return { status: "error", message: "inventory_auth_required", errorCode: "inventory_auth_required" };
  }
  return { status: "success", message: "", data: mapBootstrapToPayload(data) };
}

async function mutate(operation: Record<string, unknown>) {
  try {
    const { response, data } = await requestNativeApi<Record<string, any>>("/api/native-entry/mutate", {
      method: "POST",
      body: JSON.stringify(operation),
    });
    if (!response.ok || data.status !== "success") {
      return { status: "error", message: data.message ?? data.errorCode ?? "inventory_request_failed", errorCode: data.errorCode };
    }
    return { status: "success", message: "", data: mapBootstrapToPayload(data.bootstrap ?? {}) };
  } catch {
    return { status: "error", message: "inventory_request_failed", errorCode: "inventory_request_failed" };
  }
}

export const listCloudInventoryAction = readCloudInventory;
export const addCloudInventoryCardAction = (sourceKey: string) => mutate({ operation: "add_card", sourceKey });
export const addCloudInventoryCardsAction = (sourceKeys: string[]) => mutate({ operation: "add_cards", sourceKeys });
export const removeCloudInventoryCardAction = (sourceKey: string) => mutate({ operation: "remove_card", sourceKey });
export const recordCloudPracticeAttemptAction = (input: Record<string, unknown>) => mutate({ operation: "practice", ...input });
export const resetCloudInventoryAction = async () => ({ status: "error", message: "Inventory reset is disabled in the local Vite PoC.", errorCode: "poc_read_only" });
export const migrateLocalInventoryToCloudAction = async () => ({ status: "error", message: "Inventory migration is disabled in the local Vite PoC.", errorCode: "poc_read_only" });
export const getCloudProgressStatsAction = async () => ({ status: "error", message: "Progress stats are not included in the PoC bootstrap." });
export const loadCustomCardsAction = async () => ({ status: "success", message: "", data: [] });
export const checkOfflineDraftBatchCardLimitAction = async () => ({ status: "error", message: "Custom-card batch changes are disabled in the local Vite PoC.", errorCode: "poc_read_only" });
export const createCustomCardAction = async () => ({ status: "error", message: "Custom-card creation is disabled in the local Vite PoC.", errorCode: "poc_read_only" });
