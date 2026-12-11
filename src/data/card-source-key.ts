import type { LanguageCode, TermKind, Tier } from "@/types/domain";

export function createCardSourceKey(
  language: LanguageCode,
  tier: Tier,
  term: string,
  partOfSpeech: string,
  termKind: TermKind = "word",
) {
  return [language, tier, termKind, encodeKeyPart(term), encodeKeyPart(partOfSpeech)].join(":");
}

function encodeKeyPart(value: string) {
  return encodeURIComponent(value.normalize("NFC").toLocaleLowerCase("en"));
}
