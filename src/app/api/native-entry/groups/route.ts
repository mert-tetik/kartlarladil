import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentAuthUser } from "@/features/auth/auth-session";
import {
  CARD_GROUPS,
  CARD_GROUP_IMAGE_PATHS,
  getCardsForGroup,
} from "@/features/cards/card-groups";
import { getCardTranslation } from "@/features/cards/card-localization";
import { isLanguageCode } from "@/data/languages";
import { createTranslator } from "@/i18n/dictionaries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function responseJson(body: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function GET(request: Request) {
  const user = await getCurrentAuthUser();
  if (!user) return responseJson({ errorCode: "auth_required" }, 401);
  const language = new URL(request.url).searchParams.get("language") ?? "en";
  if (!isLanguageCode(language)) return responseJson({ errorCode: "invalid_request" }, 400);
  const t = createTranslator(user.profile.preferredUiLocale ?? "en");

  return responseJson({
    language,
    groups: CARD_GROUPS.map((definition) => ({
      id: definition.id,
      image: CARD_GROUP_IMAGE_PATHS[definition.id],
      label: t(definition.labelKey),
      description: t(definition.descriptionKey as Parameters<typeof t>[0]),
      cards: getCardsForGroup(definition.id, language).map((card) => ({
        id: card.id,
        sourceKey: card.sourceKey,
        term: card.term,
        translation: getCardTranslation(card, language),
        pronunciation: card.pronunciation,
        example: card.examples[0]?.sentence ?? card.example,
        language: card.language,
        tier: card.tier,
        termKind: card.termKind,
      })),
    })),
  });
}
