import type {
  ImageTextTranslationUsage,
  SavedImageTextTranslation,
  TranslationActionResult,
} from "@/features/cards/image-text-translate-actions";
import type { ImageTextSentencePair } from "@/features/cards/image-text-translate-schema";
import type { LanguageCode, LocaleCode } from "@/types/domain";
import { requestNativeApi } from "./http";

type TranslationAction = "count" | "usage" | "list" | "save" | "delete";

async function requestTranslationAction<T>(
  action: TranslationAction,
  payload: Record<string, unknown> = {},
): Promise<TranslationActionResult<T>> {
  try {
    const { response, data } = await requestNativeApi<TranslationActionResult<T>>(
      "/api/native-entry/image-translations",
      { method: "POST", body: JSON.stringify({ action, ...payload }) },
    );
    if (!response.ok || typeof data !== "object" || data === null || !("success" in data)) {
      return { success: false, error: "database_error" };
    }
    return data;
  } catch {
    return { success: false, error: "database_error" };
  }
}

export function getImageTextTranslationCountAction() {
  return requestTranslationAction<{ totalCount: number }>("count");
}

export function getImageTextTranslationUsageAction() {
  return requestTranslationAction<ImageTextTranslationUsage>("usage");
}

export function listImageTextTranslationsAction() {
  return requestTranslationAction<{
    translations: SavedImageTextTranslation[];
    totalCount: number;
  }>("list");
}

export function saveImageTextTranslationAction(input: {
  sourceLanguage: LanguageCode;
  nativeLocale: LocaleCode;
  sentences: ImageTextSentencePair[];
}) {
  return requestTranslationAction<SavedImageTextTranslation>("save", input);
}

export function deleteImageTextTranslationAction(id: string) {
  return requestTranslationAction<{ id: string }>("delete", { id });
}
