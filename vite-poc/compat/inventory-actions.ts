import { requestNativeApi } from "./http";
import type { GeneratedCardDraft } from "@/features/cards/custom-card-types";
import type {
  InventoryCard,
  LanguageCode,
  LimitErrorCode,
  PracticeAttempt,
  ProgressStats,
  TermKind,
  Tier,
  VocabularyCard,
} from "@/types/domain";

interface CloudActionResult<T> {
  status: "success" | "error";
  message: string;
  errorCode?: LimitErrorCode;
  data?: T;
}

interface CloudInventoryPayload {
  cards: InventoryCard[];
  attempts: PracticeAttempt[];
}

interface CloudBatchInventoryPayload extends CloudInventoryPayload {
  addedCardIds: string[];
  remainingCardIds: string[];
}

interface CustomCardCreationPayload {
  card: InventoryCard;
  vocabularyCard: VocabularyCard;
}

type ApiResult<T> = {
  status?: "success" | "error";
  message?: string;
  errorCode?: string;
  data?: T;
};

function errorResult<T = never>(data: ApiResult<unknown>, fallback: string): CloudActionResult<T> {
  return {
    status: "error",
    message: data.message ?? data.errorCode ?? fallback,
    errorCode: data.errorCode as LimitErrorCode | undefined,
  };
}

function normalizeInventoryPayload(value: unknown): CloudInventoryPayload {
  if (!value || typeof value !== "object") return { cards: [], attempts: [] };
  const payload = value as Record<string, unknown>;
  const cards = Array.isArray(payload.cards) ? payload.cards.flatMap((item): InventoryCard[] => {
    if (!item || typeof item !== "object") return [];
    const card = item as Record<string, unknown>;
    if (typeof card.cardId !== "string" || !card.cardId) return [];
    return [{
      cardId: card.cardId,
      status: card.status === "learned" ? "learned" : "active",
      correctCount: typeof card.correctCount === "number" ? card.correctCount : 0,
      addedAt: typeof card.addedAt === "string" ? card.addedAt : "",
      ...(typeof card.learnedAt === "string" ? { learnedAt: card.learnedAt } : {}),
    }];
  }) : [];
  const attempts = Array.isArray(payload.attempts) ? payload.attempts.flatMap((item): PracticeAttempt[] => {
    if (!item || typeof item !== "object") return [];
    const attempt = item as Record<string, unknown>;
    if (typeof attempt.id !== "string" || typeof attempt.cardId !== "string") return [];
    return [{
      id: attempt.id,
      cardId: attempt.cardId,
      selectedAnswer: typeof attempt.selectedAnswer === "string" ? attempt.selectedAnswer : "",
      correctAnswer: typeof attempt.correctAnswer === "string" ? attempt.correctAnswer : "",
      isCorrect: attempt.isCorrect === true,
      mode: attempt.mode === "learned" ? "learned" : "active",
      createdAt: typeof attempt.createdAt === "string" ? attempt.createdAt : "",
    }];
  }) : [];

  return { cards, attempts };
}

async function readCloudInventory(): Promise<CloudActionResult<CloudInventoryPayload>> {
  try {
    const { response, data } = await requestNativeApi<ApiResult<CloudInventoryPayload>>("/api/native-entry/inventory");
    if (!response.ok || data.status !== "success" || !data.data) {
      return errorResult(data, response.status === 401 ? "inventory_auth_required" : "inventory_request_failed");
    }
    return { status: "success", message: "", data: normalizeInventoryPayload(data.data) };
  } catch {
    return { status: "error", message: "inventory_request_failed" };
  }
}

async function mutate<T>(
  operation: Record<string, unknown>,
  normalize: (value: unknown) => T,
): Promise<CloudActionResult<T>> {
  try {
    const { response, data } = await requestNativeApi<ApiResult<CloudInventoryPayload>>("/api/native-entry/mutate", {
      method: "POST",
      body: JSON.stringify(operation),
    });
    if (!response.ok || data.status !== "success") {
      return errorResult<T>(data, "inventory_request_failed");
    }
    return {
      status: "success",
      message: "",
      data: normalize(data.data),
    };
  } catch {
    return { status: "error", message: "inventory_request_failed" };
  }
}

function normalizeBatchInventoryPayload(value: unknown): CloudBatchInventoryPayload {
  const payload = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    ...normalizeInventoryPayload(value),
    addedCardIds: Array.isArray(payload.addedCardIds)
      ? payload.addedCardIds.filter((cardId): cardId is string => typeof cardId === "string")
      : [],
    remainingCardIds: Array.isArray(payload.remainingCardIds)
      ? payload.remainingCardIds.filter((cardId): cardId is string => typeof cardId === "string")
      : [],
  };
}

export const listCloudInventoryAction = readCloudInventory;
export const addCloudInventoryCardAction = (sourceKey: string) =>
  mutate({ operation: "add_card", sourceKey }, normalizeInventoryPayload);
export const addCloudInventoryCardsAction = (sourceKeys: string[]) =>
  mutate({ operation: "add_cards", sourceKeys }, normalizeBatchInventoryPayload);
export const removeCloudInventoryCardAction = (sourceKey: string) =>
  mutate({ operation: "remove_card", sourceKey }, normalizeInventoryPayload);
export const recordCloudPracticeAttemptAction = (input: Record<string, unknown>) =>
  mutate({ operation: "practice", ...input }, normalizeInventoryPayload);

export async function resetCloudInventoryAction(): Promise<CloudActionResult<CloudInventoryPayload>> {
  try {
    const { response, data } = await requestNativeApi<ApiResult<CloudInventoryPayload>>("/api/native-entry/inventory", {
      method: "POST",
      body: JSON.stringify({ operation: "reset" }),
    });
    if (!response.ok || data.status !== "success") return errorResult(data, "inventory_reset_failed");
    return { status: "success", message: "", data: normalizeInventoryPayload(data.data) };
  } catch {
    return { status: "error", message: "inventory_reset_failed" };
  }
}

export async function migrateLocalInventoryToCloudAction(
  cards: InventoryCard[],
): Promise<CloudActionResult<CloudInventoryPayload>> {
  try {
    const { response, data } = await requestNativeApi<ApiResult<CloudInventoryPayload>>("/api/native-entry/inventory", {
      method: "POST",
      body: JSON.stringify({ operation: "migrate", cards }),
    });
    if (!response.ok || data.status !== "success") return errorResult(data, "inventory_migration_failed");
    return { status: "success", message: "", data: normalizeInventoryPayload(data.data) };
  } catch {
    return { status: "error", message: "inventory_migration_failed" };
  }
}

export async function getCloudProgressStatsAction(): Promise<CloudActionResult<ProgressStats>> {
  try {
    const { response, data } = await requestNativeApi<ApiResult<ProgressStats>>("/api/native-entry/progress");
    if (!response.ok || data.status !== "success" || !data.data) return errorResult(data, "progress_unavailable");
    return { status: "success", message: "", data: data.data };
  } catch {
    return { status: "error", message: "progress_unavailable" };
  }
}

export async function loadCustomCardsAction(): Promise<CloudActionResult<VocabularyCard[]>> {
  try {
    const { response, data } = await requestNativeApi<ApiResult<VocabularyCard[]>>("/api/native-entry/custom-cards");
    if (!response.ok || data.status !== "success") return errorResult(data, "custom_cards_unavailable");
    return { status: "success", message: "", data: data.data ?? [] };
  } catch {
    return { status: "error", message: "custom_cards_unavailable" };
  }
}

export async function checkOfflineDraftBatchCardLimitAction(input: {
  languages: LanguageCode[];
}): Promise<CloudActionResult<null>> {
  try {
    const { response, data } = await requestNativeApi<ApiResult<null>>("/api/native-entry/custom-card-limit", {
      method: "POST",
      body: JSON.stringify(input),
    });
    if (!response.ok || data.status !== "success") return errorResult(data, "custom_card_limit_check_failed");
    return { status: "success", message: "", data: null };
  } catch {
    return { status: "error", message: "custom_card_limit_check_failed" };
  }
}

export async function createCustomCardAction(input: {
  language: LanguageCode;
  tier: Tier;
  termKind: TermKind;
  draft: GeneratedCardDraft;
  idempotencyKey?: string;
}): Promise<CloudActionResult<CustomCardCreationPayload>> {
  try {
    const { response, data } = await requestNativeApi<ApiResult<CustomCardCreationPayload>>("/api/native-entry/custom-card", {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: input.idempotencyKey,
        language: input.language,
        tier: input.tier,
        termKind: input.termKind,
        term: input.draft.term,
        partOfSpeech: input.draft.partOfSpeech,
        pronunciation: input.draft.pronunciation,
        translations: input.draft.translations,
        examples: input.draft.examples.map((example) => ({
          sentence: example.example,
          translation: example.translation,
        })),
        definitions: input.draft.definitions,
        grammar: input.draft.grammar,
      }),
    });
    if (!response.ok || data.status !== "success" || !data.data) return errorResult(data, "custom_card_creation_failed");
    return { status: "success", message: "", data: data.data };
  } catch {
    return { status: "error", message: "custom_card_creation_failed" };
  }
}
