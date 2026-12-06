import {
  deleteImageTextTranslationAction,
  getImageTextTranslationCountAction,
  getImageTextTranslationUsageAction,
  listImageTextTranslationsAction,
  saveImageTextTranslationAction,
} from "@/features/cards/image-text-translate-actions";
import type { ImageTextSentencePair } from "@/features/cards/image-text-translate-schema";
import type { LanguageCode, LocaleCode } from "@/types/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as {
    action?: unknown;
    id?: unknown;
    sourceLanguage?: unknown;
    nativeLocale?: unknown;
    sentences?: unknown;
  } | null;

  if (body?.action === "list") {
    return Response.json(await listImageTextTranslationsAction(), {
      headers: { "Cache-Control": "no-store, private" },
    });
  }

  if (body?.action === "count") {
    return Response.json(await getImageTextTranslationCountAction(), {
      headers: { "Cache-Control": "no-store, private" },
    });
  }

  if (body?.action === "usage") {
    return Response.json(await getImageTextTranslationUsageAction(), {
      headers: { "Cache-Control": "no-store, private" },
    });
  }

  if (body?.action === "delete" && typeof body.id === "string") {
    return Response.json(await deleteImageTextTranslationAction(body.id), {
      headers: { "Cache-Control": "no-store, private" },
    });
  }

  if (
    body?.action === "save"
    && typeof body.sourceLanguage === "string"
    && typeof body.nativeLocale === "string"
    && Array.isArray(body.sentences)
  ) {
    return Response.json(await saveImageTextTranslationAction({
      sourceLanguage: body.sourceLanguage as LanguageCode,
      nativeLocale: body.nativeLocale as LocaleCode,
      sentences: body.sentences as ImageTextSentencePair[],
    }), {
      headers: { "Cache-Control": "no-store, private" },
    });
  }

  return Response.json({ success: false, error: "invalid_input" }, {
    status: 400,
    headers: { "Cache-Control": "no-store, private" },
  });
}
